import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { summarizeSubagentStatuses } from "@t3tools/client-runtime/state/subagent-display";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import { part, plural, useGT, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { use, useId } from "react";
import { cn } from "~/lib/utils";
import { environmentThreadDetails } from "../../state/threads";
import { AgentElapsed } from "./AgentElapsed";
import { subagentGroupTiming } from "./SubagentGroupCard.logic";
import { TimelineRowCtx, type TimelineRow } from "./timelineRowContext";
import { EnvironmentSubagentAvatar, V2LifecycleRow } from "./V2LifecycleRow";

const STACKED_AVATARS = 3;

type EventRow = Extract<TimelineRow, { kind: "event" }>;

/** Subagents launched together: one summary line that opens to a row per agent. */
export function SubagentGroupCard({
  anchorKey,
  disclosure: { groupId, expanded },
  items,
}: {
  anchorKey: string;
  disclosure: NonNullable<EventRow["agentDisclosure"]>;
  items: NonNullable<EventRow["subagents"]>;
}) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const m = useMessages();
  const listId = useId();
  const members = items.flatMap(({ item }) => (item.type === "subagent" ? [item] : []));
  const liveAgents = useAtomValue(
    environmentThreadDetails.threadAtom(
      scopeThreadRef(ctx.activeThreadEnvironmentId, members[0]!.threadId),
    ),
    (thread) => thread?.projection.subagents,
  );
  const agents = members.map((item) => {
    const live = liveAgents?.find((agent) => agent.id === item.subagentId);
    const status = live?.status ?? item.status;
    const threadId =
      item.childThreadId ??
      live?.childThreadId ??
      (item.remoteChild ?? live?.remoteChild)?.threadId;
    return {
      item,
      status,
      startedAt: live?.startedAt ?? item.startedAt,
      completedAt: live?.completedAt ?? item.completedAt,
      // These stay in view while the card is closed, so nothing waits on the user unseen.
      needsAttention:
        status === "failed" ||
        status === "waiting" ||
        (threadId != null && ctx.subagentRequests?.has(threadId) === true),
    };
  });
  const active = agents.some(({ status }) => isOrchestrationV2WorkActive(status));
  const failed = agents.some(({ status }) => status === "failed");
  const label = gt`${plural(
    { count: agents.length },
    {
      one: part`${{ count: agents.length }} subagent`,
      other: part`${{ count: agents.length }} subagents`,
    },
  )}`;
  const summary = summarizeSubagentStatuses(
    agents.map(({ status }) => status),
    m,
  );
  const shown = expanded ? agents : agents.filter(({ needsAttention }) => needsAttention);
  return (
    <div
      data-subagent-group
      className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/30"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={shown.length > 0 ? listId : undefined}
        data-scroll-anchor-ignore
        onClick={() => ctx.onToggleWorkGroup(groupId, anchorKey)}
        className="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 px-2 text-left text-xs text-muted-foreground transition-colors select-none hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
          {agents.slice(0, STACKED_AVATARS).map(({ item }) => (
            <EnvironmentSubagentAvatar
              key={item.id}
              environmentId={ctx.activeThreadEnvironmentId}
              providerInstanceId={item.providerInstanceId}
              driver={item.driver}
              remote={item.remoteChild}
            />
          ))}
          {agents.length > STACKED_AVATARS ? (
            <span className="relative inline-flex size-6 items-center justify-center rounded-full bg-muted text-3xs font-medium ring-2 ring-background">
              +{agents.length - STACKED_AVATARS}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-sm font-medium text-foreground">{label}</span>
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            active ? "text-info-foreground" : failed && "text-destructive-foreground",
          )}
        >
          {summary}
        </span>
        <AgentElapsed
          environmentId={ctx.activeThreadEnvironmentId}
          agent={subagentGroupTiming(agents)}
        />
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-180")}
        />
      </button>
      {shown.length > 0 ? (
        <div id={listId} className="border-t border-border/60 px-1.5 py-1">
          {shown.map(({ item }) => (
            <V2LifecycleRow
              key={item.id}
              environmentId={ctx.activeThreadEnvironmentId}
              item={item}
              runs={ctx.runs}
              onOpenThread={ctx.onOpenThread}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
