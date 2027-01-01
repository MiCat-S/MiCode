import { useAtomValue } from "@effect/atom-react";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import * as DateTime from "effect/DateTime";
import { part, plural, useGT, useMessages } from "gt-react-native";
import { Pressable, View } from "react-native";
import { StackActions, useNavigation } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isActiveSubagentStatus } from "@t3tools/client-runtime/state/subagentRuntime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { summarizeSubagentStatuses } from "@t3tools/client-runtime/state/subagent-display";
import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { cn } from "../../lib/cn";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import { environmentThreadDetails } from "../../state/threads";
import { subagentCardElapsed } from "./subagent-card-presentation";
import { SubagentProviderMark, useSubagentProvider } from "./SubagentRow";
import { SUBAGENT_TONE_TEXT_CLASS, SubagentStatusDot } from "./SubagentStatusDot";
import { resolveSubagentRowPresentation } from "./threadAgentsPresentation";
import { useVisibleElapsedClock } from "./use-visible-second-clock";
import { subagentThreadTarget } from "@t3tools/client-runtime/state/thread-subagents";
import { useLinkedThreadReach } from "../../state/linkedThread";
import { WorkLogBlock, WorkLogIconSlot, WorkLogPressable } from "./work-log-layout";

import { useOpenThreadInspector } from "./thread-inspector-navigation";
import { useOpenLinkedThreadRead } from "./useOpenLinkedThread";

type SubagentItem = Extract<OrchestrationV2TurnItem, { type: "subagent" }>;
const STACKED_AVATARS = 3;

function AgentMark(props: {
  readonly environmentId: EnvironmentId;
  readonly item: SubagentItem;
  /** The stack leaves account badges to the rows, so the status line keeps its width. */
  readonly stacked?: boolean;
}) {
  const provider = useSubagentProvider(props.environmentId, props.item);
  return props.stacked ? (
    <SubagentProviderMark provider={{ ...provider, showBadge: false }} size={13} />
  ) : (
    <SubagentProviderMark provider={provider} size={16} />
  );
}

function AgentElapsed({
  environmentId,
  agents,
}: {
  readonly environmentId: EnvironmentId;
  readonly agents: ReadonlyArray<SubagentItem>;
}) {
  const starts = agents.flatMap(({ startedAt }) =>
    startedAt ? [DateTime.toEpochMillis(startedAt)] : [],
  );
  const live = agents.some(({ status }) => isActiveSubagentStatus(status));
  const nowMs = useVisibleElapsedClock(
    environmentId,
    live && starts.length > 0 ? Math.min(...starts) : null,
  );
  const elapsed = subagentCardElapsed(agents, nowMs, useMessages(), useFormattingLocale());
  return elapsed ? (
    <Text className="text-xs tabular-nums text-foreground-muted">{elapsed}</Text>
  ) : null;
}

export function ThreadSubagentGroup(props: {
  readonly entry: Extract<ThreadFeedEntry, { type: "activity-group" }>;
  readonly onToggle: (groupId: string, anchorKey: string) => void;
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const openInspector = useOpenThreadInspector();
  const openLinkedRead = useOpenLinkedThreadRead();
  const { agentCard: card, activities } = props.entry;
  const members = activities.flatMap(({ projectedItem }) =>
    projectedItem.item.type === "subagent" ? [projectedItem.item] : [],
  );
  const liveAgents = useAtomValue(
    environmentThreadDetails.threadOutlineAtom(
      scopeThreadRef(props.environmentId, members[0]!.threadId),
    ),
    (thread) => thread?.projection.subagents,
  );
  const agents = members.map((item) => {
    const live = liveAgents?.find((agent) => agent.id === item.subagentId);
    return {
      ...item,
      status: live?.status ?? item.status,
      startedAt: live?.startedAt ?? item.startedAt,
      completedAt: live?.completedAt ?? item.completedAt,
      result: live?.result ?? item.result,
      progress: live?.progress ?? item.progress,
    };
  });
  const reach = useLinkedThreadReach(props.environmentId, agents);
  const shown =
    card === undefined || card.expanded
      ? agents
      : agents.filter((agent) => card.attentionIds.has(agent.id));
  const rows = shown.map((agent) => {
    const presentation = resolveSubagentRowPresentation(agent, false, messages);
    // A task in a linked environment opens there, if this app is connected to it.
    const target = subagentThreadTarget(
      agent,
      props.environmentId,
      reach.ownConnection,
      reach.isLinked,
    );
    return (
      <WorkLogPressable
        key={agent.id}
        accessible
        accessibilityRole={target === null ? undefined : "link"}
        accessibilityHint={
          target === null
            ? gt`Provider-managed agent`
            : target.linked === undefined
              ? gt`Opens this agent's thread`
              : gt`Opens a read-only view of this agent's thread on ${{ label: target.linked.label }}`
        }
        disabled={target === null}
        onPress={() => {
          if (target === null) return;
          if (target.linked !== undefined) {
            openLinkedRead(target, target.linked, agent.title, {
              source: {
                environmentId: props.environmentId,
                threadId: members[0]!.threadId,
              },
            });
            return;
          }
          if (
            openInspector(
              { environmentId: props.environmentId, threadId: members[0]!.threadId },
              {
                type: "thread",
                environmentId: target.environmentId,
                threadId: target.threadId,
              },
            )
          )
            return;
          navigation.dispatch(
            StackActions.push("Thread", {
              environmentId: String(target.environmentId),
              threadId: String(target.threadId),
            }),
          );
        }}
      >
        <WorkLogIconSlot>
          <AgentMark item={agent} environmentId={props.environmentId} />
        </WorkLogIconSlot>
        <Text numberOfLines={1} className="min-w-0 flex-1 font-t3-medium text-sm text-foreground">
          {presentation.title}
        </Text>
        <AgentElapsed environmentId={props.environmentId} agents={[agent]} />
        <Text className="text-xs text-foreground-muted">{presentation.statusLabel}</Text>
        <SubagentStatusDot tone={presentation.tone} placement="sheet" />
      </WorkLogPressable>
    );
  });
  if (card === undefined) {
    return <WorkLogBlock continues={props.entry.continuesWorkLog}>{rows}</WorkLogBlock>;
  }
  const label = gt`${plural(
    { count: agents.length },
    {
      one: part`${{ count: agents.length }} subagent`,
      other: part`${{ count: agents.length }} subagents`,
    },
  )}`;
  const summary = summarizeSubagentStatuses(
    agents.map(({ status }) => status),
    messages,
  );
  return (
    <WorkLogBlock>
      <View className="my-1 overflow-hidden rounded-xl border border-border bg-card/30">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`${{ label }}, ${{ summary }}`}
          accessibilityState={{ expanded: card.expanded }}
          onPress={() => props.onToggle(card.groupId, props.entry.id)}
          hitSlop={4}
          className="min-h-11 flex-row items-center gap-2 px-2 active:bg-subtle"
        >
          <View className="flex-row items-center">
            {agents.slice(0, STACKED_AVATARS).map((agent, index) => (
              <View
                key={agent.id}
                className={cn(
                  "h-6 min-w-6 items-center justify-center rounded-full border border-border bg-card",
                  index > 0 && "-ml-1.5",
                )}
              >
                <AgentMark item={agent} environmentId={props.environmentId} stacked />
              </View>
            ))}
            {agents.length > STACKED_AVATARS ? (
              <View className="-ml-1.5 h-6 min-w-6 items-center justify-center rounded-full border border-border bg-card">
                <Text className="text-2xs text-foreground-muted">
                  +{agents.length - STACKED_AVATARS}
                </Text>
              </View>
            ) : null}
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="font-t3-medium text-sm text-foreground">
              {label}
            </Text>
            <Text
              numberOfLines={1}
              className={cn(
                "text-2xs text-foreground-muted",
                agents.some(({ status }) => isActiveSubagentStatus(status))
                  ? SUBAGENT_TONE_TEXT_CLASS.working
                  : agents.some(({ status }) => status === "failed") &&
                      SUBAGENT_TONE_TEXT_CLASS.failed,
              )}
            >
              {summary}
            </Text>
          </View>
          <AgentElapsed environmentId={props.environmentId} agents={agents} />
          <SymbolView
            name={card.expanded ? "chevron.up" : "chevron.down"}
            size={11}
            tintColorClassName="accent-icon-subtle"
          />
        </Pressable>
        {rows.length > 0 ? (
          <View className="border-t border-border px-1.5 py-1">{rows}</View>
        ) : null}
      </View>
    </WorkLogBlock>
  );
}
