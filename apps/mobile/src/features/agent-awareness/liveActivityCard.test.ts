import { presentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { makeRawThreadShell } from "../../test-fixtures";
import type { AgentActivityProps } from "../../widgets/AgentActivity";
import { createLiveActivityCard } from "./liveActivityCard";
import { connectingAgentActivity, localAgentActivity } from "./localAgentActivity";

const desk = EnvironmentId.make("c8fcda30-952d-47b8-94f7-edf59bb116a7");
const MINUTE = 60_000;

/** A phone with one environment, whose iOS shows, closes and refuses cards like the real one. */
function makePhone() {
  let now = Date.parse("2027-01-01T10:00:00.000Z");
  let nextId = 0;
  const threads = new Map<string, Partial<OrchestrationV2ThreadShell>>();
  const screen: Array<{
    id: string;
    props: AgentActivityProps;
    staleDate: Date | undefined;
    ended?: unknown;
  }> = [];
  const phone = {
    connected: [desk] as ReadonlyArray<EnvironmentId>,
    allowed: true,
    threadsKnown: true,
    /** The Home Screen widget. */
    widget: null as AgentActivityProps | null,
    awakeFor: null as ReadonlyArray<EnvironmentId> | null,
    /** The card in the Dynamic Island. */
    island: () => screen.find((card) => card.ended === undefined),
    ended: () => screen.flatMap((card) => (card.ended === undefined ? [] : [card.ended])),
    swipeAway: () => screen.splice(0),
    status: () =>
      phone.island()?.props.activities.map((row) => `${row.threadTitle}: ${row.status}`),
    wait(ms: number) {
      for (const until = now + ms; now < until;) {
        now = Math.min(until, now + 30_000);
        card.refresh();
      }
    },
    set(title: string, thread: Partial<OrchestrationV2ThreadShell>) {
      threads.set(title, { ...thread, updatedAt: DateTime.makeUnsafe(now) });
      card.refresh();
    },
    send: () =>
      card.arm(
        desk,
        connectingAgentActivity({
          environmentId: desk,
          threadTitle: "Fix login",
          projectTitle: "app",
          nowMs: now,
        }),
      ),
  };
  const handle = (entry: (typeof screen)[number]) => ({
    getId: () => entry.id,
    update: async (props: AgentActivityProps, staleDate?: Date) => {
      Object.assign(entry, { props, staleDate });
    },
    end: async (policy: unknown) => {
      entry.ended = policy;
    },
  });
  const card = createLiveActivityCard({
    now: () => now,
    cards: () => screen.filter((entry) => entry.ended === undefined).map(handle),
    start: (props, staleDate) => {
      if (!phone.allowed) return null;
      const entry = { id: String(nextId++), props, staleDate };
      screen.push(entry);
      return handle(entry);
    },
    read: (input) =>
      localAgentActivity({
        ...input,
        threads: [...threads].map(([title, thread], index) =>
          presentThreadShell(
            desk,
            makeRawThreadShell({
              id: ThreadId.make(`0b9a1c52-7c1e-4f0e-9d3a-${String(index).padStart(12, "0")}`),
              title,
              ...thread,
            }),
          ),
        ),
        projectTitle: () => "app",
        environmentId: null,
        nowMs: now,
      }),
    connectedEnvironments: () => phone.connected,
    threadsKnown: () => phone.threadsKnown,
    onWork: (props) => {
      phone.widget = props;
    },
    stayAwake: (environmentIds) => {
      phone.awakeFor = environmentIds;
    },
  });
  return Object.assign(phone, { card });
}

const running = { status: "running", activityRunStatus: "running" } as const;
const completed = { status: "completed", activityRunStatus: null } as const;
const approval = {
  ...running,
  pendingRuntimeRequest: { id: RuntimeRequestId.make("request"), kind: "command" },
} as unknown as Partial<OrchestrationV2ThreadShell>;

describe("the Live Activity card", () => {
  let phone: ReturnType<typeof makePhone>;
  beforeEach(() => {
    phone = makePhone();
  });

  it("follows the work after the user leaves the app, shows the result, then goes", () => {
    phone.send();
    expect(phone.status()).toEqual(["Fix login: Connecting"]);
    phone.set("Fix login", running);
    phone.card.setForeground(false);
    expect(phone.status()).toEqual(["Fix login: Working"]);
    expect(phone.awakeFor).toEqual([desk]);

    // Hours of work must not read as out of date while the phone can see it run.
    phone.wait(3 * 60 * MINUTE);
    expect(phone.island()!.staleDate!.getTime()).toBeGreaterThan(
      Date.parse("2027-01-01T13:00:00.000Z"),
    );
    expect(phone.awakeFor).toEqual([desk]);

    phone.set("Fix login", approval);
    expect(phone.status()).toEqual(["Fix login: Approval"]);
    phone.set("Fix login", completed);
    expect(phone.status()).toEqual(["Fix login: Done"]);
    expect(phone.island()!.props.activeCount).toBe(0);
    expect(phone.awakeFor).not.toBeNull();

    phone.wait(6 * MINUTE);
    expect(phone.island()).toBeUndefined();
    expect(phone.awakeFor).toBeNull();
  });

  it("lets the phone sleep when nothing it waits for will change soon", () => {
    phone.set("Fix login", running);
    phone.card.setForeground(false);
    phone.set("Fix login", approval);
    phone.wait(20 * MINUTE);
    expect(phone.awakeFor).toEqual([desk]);
    phone.wait(20 * MINUTE);
    expect(phone.awakeFor).toBeNull();
    // The question is still open, so the card must not call itself out of date.
    expect(phone.status()).toEqual(["Fix login: Approval"]);
    expect(phone.island()!.staleDate).toBeUndefined();
  });

  it("stops vouching for an environment it lost, and recovers with it", () => {
    phone.set("Fix login", running);
    phone.card.setForeground(false);
    phone.connected = [];
    phone.wait(MINUTE / 2);
    expect(phone.status()).toEqual(["Fix login: Working"]);
    phone.wait(2 * MINUTE);
    expect(phone.status()).toEqual(["Fix login: Out of date"]);
    expect(phone.awakeFor).toEqual([desk]);
    phone.connected = [desk];
    phone.wait(MINUTE / 2);
    expect(phone.status()).toEqual(["Fix login: Working"]);
    phone.connected = [];
    phone.wait(15 * MINUTE);
    expect(phone.awakeFor).toBeNull();
  });

  it("stays closed once the user swipes it away, until they send again", () => {
    phone.set("Fix login", running);
    phone.card.setForeground(false);
    phone.swipeAway();
    phone.wait(MINUTE);
    expect(phone.awakeFor).toBeNull();
    phone.card.setForeground(true);
    phone.wait(MINUTE);
    expect(phone.island()).toBeUndefined();
    phone.send();
    expect(phone.island()).toBeDefined();
  });

  it("asks iOS again when the user comes back from allowing Live Activities", () => {
    phone.allowed = false;
    phone.set("Fix login", running);
    phone.card.setForeground(false);
    expect(phone.awakeFor).toBeNull();
    phone.allowed = true;
    phone.card.setForeground(true);
    expect(phone.status()).toEqual(["Fix login: Working"]);
  });

  it("drops a card for a send that never ran, and every card once it is turned off", () => {
    phone.send();
    phone.wait(MINUTE);
    expect(phone.island()).toBeUndefined();

    phone.set("Fix login", running);
    phone.card.setEnabled(false);
    phone.wait(MINUTE);
    expect(phone.island()).toBeUndefined();
    expect(phone.awakeFor).toBeNull();
  });

  it("follows a send right after launch, and keeps an earlier card until threads are known", () => {
    phone.threadsKnown = false;
    phone.send();
    phone.card.setForeground(false);
    expect(phone.awakeFor).toEqual([desk]);
    phone.wait(20_000);
    expect(phone.status()).toEqual(["Fix login: Connecting"]);
    phone.threadsKnown = true;
    phone.set("Fix login", running);
    expect(phone.status()).toEqual(["Fix login: Working"]);
    expect(phone.widget?.activeCount).toBe(1);
    phone.card.setForeground(true);
    phone.set("Fix login", completed);
    expect(phone.widget).toBeNull();
  });

  it("keeps results of work it never showed off the card", () => {
    phone.set("Old", completed);
    phone.set("Fix login", running);
    expect(phone.status()).toEqual(["Fix login: Working"]);
  });

  it("fits the 4 KB iOS allows with long titles", () => {
    for (let index = 0; index < 8; index++)
      phone.set(`${index}${"很长的标题".repeat(40)}`, approval);
    const { props } = phone.island()!;
    expect(props.activeCount).toBe(8);
    expect(props.activities).toHaveLength(5);
    const state = JSON.stringify({ name: "AgentActivity", props: JSON.stringify(props) });
    expect(new TextEncoder().encode(state).length).toBeLessThan(4_000);
  });
});
