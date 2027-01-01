import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { projectThreadAwarenessV2 } from "@t3tools/shared/agentAwareness";
import { mSource, msg } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";
import type { AgentActivityPhase, AgentActivityProps } from "../../widgets/AgentActivity";
import { agentActivityText } from "../../widgets/agentActivityWidgetTimeline";

/** The card draws at most this many rows. */
const MAX_ROWS = 5;
/** A result leaves the card after this long while other agents still work. */
const FINISHED_SHOWN_MS = 15 * 60_000;
// iOS drops any update over 4 KB, and a row has one line for both titles.
const THREAD_TITLE_CHARACTERS = 40;
const PROJECT_TITLE_CHARACTERS = 20;

function clip(title: string, characters: number): string {
  const all = Array.from(title);
  return all.length <= characters ? title : `${all.slice(0, characters - 1).join("")}…`;
}

/** The card's copy, with only the counts it shows now. */
function cardText(activeCount: number, attentionCount: number, resolve: MessageResolver) {
  const text = agentActivityText(Math.max(activeCount, attentionCount), resolve);
  const only = (table: Readonly<Record<string, string>>, count: number) => {
    const value = table[count];
    return value === undefined ? {} : { [count]: value };
  };
  return {
    ...text,
    activeAgents: only(text.activeAgents, activeCount),
    active: only(text.active, activeCount),
    needAttention: only(text.needAttention, attentionCount),
    needYou: only(text.needYou, attentionCount),
  };
}

/** Labels match the thread list's, so a thread reads the same inside and outside the app. */
function phaseLabel(phase: AgentActivityPhase, resolve: MessageResolver): string {
  switch (phase) {
    case "waiting_for_approval":
      return resolve(msg({ context: "thread status, waiting for approval" })`Approval`);
    case "waiting_for_input":
      return resolve(msg({ context: "thread status, waiting for user input" })`Input`);
    case "completed":
      return resolve(msg({ context: "thread status, turn finished" })`Done`);
    case "failed":
      return resolve(msg({ context: "thread status" })`Failed`);
    case "starting":
      return resolve(msg({ context: "agent status" })`Connecting`);
    case "running":
      return resolve(msg({ context: "thread status" })`Working`);
    case "stale":
      return resolve(msg("Out of date"));
  }
}

const isFinished = (phase: AgentActivityPhase) => phase === "completed" || phase === "failed";
const isWaiting = (phase: AgentActivityPhase) =>
  phase === "waiting_for_approval" || phase === "waiting_for_input";

function phaseOrder(phase: AgentActivityPhase): number {
  if (isWaiting(phase)) return 0;
  return isFinished(phase) ? 2 : 1;
}

export const threadKey = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
  `${thread.environmentId}/${thread.id}`;

export interface LocalAgentActivity {
  readonly props: AgentActivityProps;
  /** Live rows, by what they need next. Out-of-date rows are in neither. */
  readonly working: number;
  readonly waiting: number;
  readonly stale: number;
  /** The environments with live work. */
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  readonly liveThreads: ReadonlySet<string>;
}

/** What the card shows, from the threads this phone already follows. */
export function localAgentActivity(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly projectTitle: (environmentId: EnvironmentId, projectId: ProjectId) => string | undefined;
  /** Only this environment's threads, or all of them for null. */
  readonly environmentId: EnvironmentId | null;
  /** Environments out of reach for so long that their rows may no longer be true. */
  readonly staleEnvironments: ReadonlySet<EnvironmentId>;
  /** Threads the card showed at work. Their result stays on it; older results never appear. */
  readonly tracked: ReadonlySet<string>;
  readonly nowMs: number;
  readonly resolve?: MessageResolver;
}): LocalAgentActivity {
  const resolve = input.resolve ?? mSource;
  const rows: Array<AgentActivityProps["activities"][number]> = [];
  const environmentIds = new Set<EnvironmentId>();
  const liveThreads = new Set<string>();
  let working = 0;
  let waiting = 0;
  let stale = 0;
  for (const shell of input.threads) {
    if (input.environmentId !== null && shell.environmentId !== input.environmentId) continue;
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    const { source } = shell;
    const key = threadKey(shell);
    // Nearly every thread is idle, and this runs on each change to any of them.
    if (
      source.activityRunStatus == null &&
      source.pendingRuntimeRequest === null &&
      shell.pendingSubagentRequest == null &&
      shell.pendingBackgroundTasks.length === 0 &&
      shell.runtime === null &&
      !input.tracked.has(key)
    ) {
      continue;
    }
    const state = projectThreadAwarenessV2({
      environmentId: shell.environmentId,
      project: { title: input.projectTitle(shell.environmentId, shell.projectId) ?? "" },
      thread: source,
      pendingSubagentRequest:
        shell.pendingSubagentRequest == null
          ? null
          : {
              requestId: "",
              updatedAt: source.updatedAt,
              waitsForInput: shell.pendingSubagentRequest === "user_input",
            },
    });
    if (state === null) continue;
    if (
      isFinished(state.phase) &&
      (!input.tracked.has(key) || input.nowMs - Date.parse(state.updatedAt) > FINISHED_SHOWN_MS)
    ) {
      continue;
    }
    let phase = state.phase;
    if (!isFinished(phase)) {
      liveThreads.add(key);
      environmentIds.add(shell.environmentId);
      if (input.staleEnvironments.has(shell.environmentId)) {
        phase = "stale";
        stale++;
      } else if (isWaiting(phase)) waiting++;
      else working++;
    }
    rows.push({
      environmentId: shell.environmentId,
      threadId: shell.id,
      projectTitle: clip(state.projectTitle, PROJECT_TITLE_CHARACTERS),
      threadTitle: clip(state.threadTitle, THREAD_TITLE_CHARACTERS),
      modelTitle: "",
      phase,
      status: phaseLabel(phase, resolve),
      updatedAt: state.updatedAt,
      deepLink: state.deepLink,
    });
  }
  rows.sort(
    (a, b) => phaseOrder(a.phase) - phaseOrder(b.phase) || b.updatedAt.localeCompare(a.updatedAt),
  );
  const activeCount = liveThreads.size;
  const activities = rows.slice(0, MAX_ROWS);
  return {
    props: {
      text: cardText(activeCount, activities.filter((row) => isWaiting(row.phase)).length, resolve),
      title: "MI Code",
      subtitle:
        activeCount > 0
          ? resolve(msg("Agent work in progress"))
          : resolve(
              activities.some((row) => row.phase === "failed")
                ? msg("Agent work failed")
                : msg("Agent work completed"),
            ),
      activeCount,
      updatedAt: activities[0]?.updatedAt ?? "",
      activities,
    },
    working,
    waiting,
    stale,
    environmentIds: [...environmentIds],
    liveThreads,
  };
}

/** The card a send puts up before its run shows in the thread list. */
export function connectingAgentActivity(input: {
  readonly environmentId: EnvironmentId;
  readonly threadTitle: string;
  readonly projectTitle: string;
  readonly nowMs: number;
  readonly resolve?: MessageResolver;
}): AgentActivityProps {
  const resolve = input.resolve ?? mSource;
  const updatedAt = new Date(input.nowMs).toISOString();
  return {
    text: cardText(1, 0, resolve),
    title: "MI Code",
    subtitle: resolve(msg("Agent work in progress")),
    activeCount: 1,
    updatedAt,
    activities: [
      {
        environmentId: input.environmentId,
        threadId: "",
        projectTitle: clip(input.projectTitle, PROJECT_TITLE_CHARACTERS),
        threadTitle: clip(input.threadTitle, THREAD_TITLE_CHARACTERS),
        modelTitle: "",
        phase: "starting",
        status: phaseLabel("starting", resolve),
        updatedAt,
        deepLink: "/",
      },
    ],
  };
}
