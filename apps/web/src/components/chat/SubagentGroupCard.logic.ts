import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

/** One span for the whole group: the first start to the last finish, still open while any runs. */
export function subagentGroupTiming(
  agents: ReadonlyArray<Pick<OrchestrationV2TurnItem, "status" | "startedAt" | "completedAt">>,
) {
  const starts = agents.flatMap(({ startedAt }) =>
    startedAt ? [DateTime.toEpochMillis(startedAt)] : [],
  );
  const ends = agents.flatMap(({ completedAt }) =>
    completedAt ? [DateTime.toEpochMillis(completedAt)] : [],
  );
  const live = agents.some(({ status }) => isOrchestrationV2WorkActive(status));
  return {
    status: live ? ("running" as const) : ("completed" as const),
    startedAt: starts.length > 0 ? new Date(Math.min(...starts)).toISOString() : null,
    completedAt:
      !live && ends.length === agents.length ? new Date(Math.max(...ends)).toISOString() : null,
  };
}
