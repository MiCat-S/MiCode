import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import type { AgentActivityProps } from "../../widgets/AgentActivity";
import type { LocalAgentActivity } from "./localAgentActivity";

/** iOS dims a working card this long after its last update, for when the app was closed by force. */
const STALE_AFTER_MS = 10 * 60_000;
/** Renews that date while the work is still known to run. */
const RENEW_STALE_AFTER_MS = 4 * 60_000;
/** A result stays in the Dynamic Island this long; iOS keeps an ended card only on the Lock Screen. */
const DONE_SHOWN_MS = 5 * 60_000;
const ENDED_ON_LOCK_SCREEN_MS = 15 * 60_000;
/** A send whose run never shows up, such as one the server refused. */
const ARMED_MS = 30_000;
/** Connections drop for a moment on every network change; only a longer loss makes rows doubtful. */
const DISCONNECTED_GRACE_MS = 60_000;
/** An open question can wait overnight. Its card keeps showing it, but the phone may sleep. */
const AWAKE_WHILE_WAITING_MS = 30 * 60_000;
const AWAKE_WHILE_STALE_MS = 10 * 60_000;

export interface Card {
  getId(): string;
  update(props: AgentActivityProps, staleDate?: Date): Promise<void>;
  end(policy: "immediate" | { readonly after: Date }, props?: AgentActivityProps): Promise<void>;
}

export interface LiveActivityCardDeps {
  readonly now: () => number;
  /** The cards iOS still shows. One the user swiped away is not among them. */
  readonly cards: () => ReadonlyArray<Card>;
  /** Null when iOS refuses, as with Live Activities turned off in Settings. Foreground only. */
  readonly start: (props: AgentActivityProps, staleDate?: Date) => Card | null;
  readonly read: (input: {
    readonly staleEnvironments: ReadonlySet<EnvironmentId>;
    readonly tracked: ReadonlySet<string>;
  }) => LocalAgentActivity;
  readonly connectedEnvironments: () => ReadonlyArray<EnvironmentId>;
  /** Keeps the app running after the user leaves it, with these environments connected. */
  readonly stayAwake: (environmentIds: ReadonlyArray<EnvironmentId> | null) => void;
  /** False right after launch, while the threads may still be those of the last session. */
  readonly threadsKnown: () => boolean;
  /** The work on the card each time it is known anew, or null once there is none. */
  readonly onWork: (props: AgentActivityProps | null) => void;
}

/**
 * One Live Activity for everything the agents do. The app itself keeps it current: MI Code has no
 * push service, so while agents work it also keeps the app awake in the background.
 */
export function createLiveActivityCard(deps: LiveActivityCardDeps) {
  let foreground = true;
  let enabled = true;
  let card: Card | null = null;
  let shown = "";
  let renewedAt = 0;
  const tracked = new Set<string>();
  const disconnectedSince = new Map<EnvironmentId, number>();
  let armed: { readonly environmentId: EnvironmentId; readonly until: number } | null = null;
  let doneAt: number | null = null;
  let waitingSince: number | null = null;
  let staleSince: number | null = null;
  // Holds until this work ends or the user sends something: a card the user closed stays closed.
  let refused: "closed" | "by-ios" | null = null;

  const ignore = (operation: Promise<void>) => void operation.catch(() => {});

  const end = (policy: Parameters<Card["end"]>[0], props?: AgentActivityProps) => {
    if (card !== null) {
      ignore(card.end(policy, props));
      deps.onWork(null);
    }
    card = null;
    shown = "";
    tracked.clear();
    armed = null;
    doneAt = null;
    waitingSince = null;
    staleSince = null;
    deps.stayAwake(null);
  };

  const show = (props: AgentActivityProps, staleDate: Date | undefined, renew: boolean) => {
    // Times differ on every read without changing what the card draws.
    const content = JSON.stringify([
      props.activeCount,
      props.text,
      props.activities.map(({ updatedAt: _, ...row }) => row),
    ]);
    if (card === null) {
      card = deps.start(props, staleDate);
      if (card === null) {
        refused = "by-ios";
        return;
      }
    } else if (content !== shown || renew) {
      ignore(card.update(props, staleDate));
    } else {
      return;
    }
    renewedAt = deps.now();
    deps.onWork(props.activeCount > 0 ? props : null);
    shown = content;
  };

  /** Takes over the card of an earlier launch, and notices one the user closed. */
  const reconcile = () => {
    const live = deps.cards();
    if (card !== null && !live.some((other) => other.getId() === card?.getId())) {
      end("immediate");
      refused = "closed";
    }
    if (card === null) {
      card = live[0] ?? null;
      shown = "";
    }
    for (const other of live) {
      if (other.getId() !== card?.getId()) ignore(other.end("immediate"));
    }
  };

  const staleEnvironments = (now: number) => {
    const connected = new Set(deps.connectedEnvironments());
    for (const id of connected) disconnectedSince.delete(id);
    return (ids: ReadonlyArray<EnvironmentId>) =>
      new Set(
        ids.filter((id) => {
          if (connected.has(id)) return false;
          const since = disconnectedSince.get(id) ?? now;
          disconnectedSince.set(id, since);
          return now - since >= DISCONNECTED_GRACE_MS;
        }),
      );
  };

  const refresh = () => {
    reconcile();
    if (!enabled) {
      if (card !== null) end("immediate");
      return;
    }
    if (armed === null && !deps.threadsKnown()) return;
    const now = deps.now();
    const staleAmong = staleEnvironments(now);
    let activity = deps.read({ staleEnvironments: new Set(), tracked });
    const stale = staleAmong(activity.environmentIds);
    if (stale.size > 0) activity = deps.read({ staleEnvironments: stale, tracked });
    const { props, working, waiting } = activity;

    if (props.activeCount > 0) {
      armed = null;
      doneAt = null;
      waitingSince = working > 0 ? null : waiting > 0 ? (waitingSince ?? now) : null;
      staleSince = working > 0 || waiting > 0 ? null : (staleSince ?? now);
      if (card === null && (!foreground || refused !== null)) {
        deps.stayAwake(null);
        return;
      }
      for (const key of activity.liveThreads) tracked.add(key);
      // A question stays true until someone answers it, so only running work can go stale.
      show(
        props,
        working > 0 ? new Date(now + STALE_AFTER_MS) : undefined,
        working > 0 && now - renewedAt >= RENEW_STALE_AFTER_MS,
      );
      const awake =
        card !== null &&
        (waitingSince === null || now - waitingSince < AWAKE_WHILE_WAITING_MS) &&
        (staleSince === null || now - staleSince < AWAKE_WHILE_STALE_MS);
      deps.stayAwake(awake ? activity.environmentIds : null);
      return;
    }

    refused = null;
    if (card === null) return;
    if (armed !== null && now < armed.until) {
      deps.stayAwake([armed.environmentId]);
      return;
    }
    // In the app the result is on screen. Work that was stopped has none.
    if (foreground || props.activities.length === 0) {
      end("immediate");
      return;
    }
    doneAt ??= now;
    if (now - doneAt >= DONE_SHOWN_MS) {
      end({ after: new Date(doneAt + ENDED_ON_LOCK_SCREEN_MS) }, props);
      return;
    }
    show(props, undefined, false);
    deps.stayAwake([]);
  };

  return {
    refresh,
    /** Whether a card is up, so its clocks need a regular refresh. */
    isShown: () => card !== null,
    setForeground(next: boolean) {
      if (next === foreground) return;
      foreground = next;
      if (next) {
        // iOS Settings may have changed while the app was away.
        if (refused === "by-ios") refused = null;
      } else {
        // The limits on staying awake count from when the user leaves.
        waitingSince = null;
        staleSince = null;
      }
      refresh();
    },
    setEnabled(next: boolean) {
      if (enabled === next) return;
      enabled = next;
      refused = null;
      refresh();
    },
    /** A card can only start in the foreground, so a send starts it before its run shows up. */
    arm(environmentId: EnvironmentId, props: AgentActivityProps) {
      if (!enabled || !foreground) return;
      reconcile();
      refused = null;
      if (card !== null) return;
      const now = deps.now();
      armed = { environmentId, until: now + ARMED_MS };
      show(props, new Date(now + STALE_AFTER_MS), false);
      if (card === null) armed = null;
      else deps.stayAwake([environmentId]);
    },
  };
}
