import type { OrchestrationV2StoredEvent } from "@t3tools/contracts/orchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import { chatMarkdownImageSources } from "@t3tools/shared/markdownPipeline";
import { isSentMessageToolName, sentMessageFromToolItem } from "@t3tools/shared/toolOutput";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { captureReplyImageSources } from "../assets/ReplyImageCopies.ts";
import * as ProjectStore from "./ProjectStore.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ThreadCommandExecutor from "./ThreadCommandExecutor.ts";

type ScheduleCapture = (events: ReadonlyArray<OrchestrationV2StoredEvent>) => Effect.Effect<void>;

export const ScheduleReplyImageCapture = Context.Reference<ScheduleCapture>(
  "t3/orchestration-v2/ScheduleReplyImageCapture",
  { defaultValue: () => () => Effect.void },
);

const hasImageMarkup = (text: string) => text.includes("![") || /<img/i.test(text);

function imageReplySource({ event }: OrchestrationV2StoredEvent) {
  if (event.type === "message.updated") {
    const { creationSource, role, streaming, workflowScript, text } = event.payload;
    return creationSource === "provider" &&
      role === "assistant" &&
      !streaming &&
      !workflowScript &&
      hasImageMarkup(text)
      ? text
      : undefined;
  }
  if (
    event.type === "turn-item.updated" &&
    event.payload.type === "dynamic_tool" &&
    event.payload.status === "completed" &&
    isSentMessageToolName(event.payload.toolName) &&
    event.payload.output != null
  ) {
    return event.payload;
  }
}

function imageReplyText(source: NonNullable<ReturnType<typeof imageReplySource>>) {
  if (typeof source === "string") return source;
  // Encoded JSON can escape markup characters. Leave those strings to the normal decoder.
  if (
    typeof source.output === "string" &&
    !hasImageMarkup(source.output) &&
    !source.output.includes("\\u")
  )
    return undefined;
  const text = sentMessageFromToolItem(source);
  return text !== undefined && hasImageMarkup(text) ? text : undefined;
}

export const layer = Layer.effect(
  ScheduleReplyImageCapture,
  Effect.gen(function* () {
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const projects = yield* ProjectStore.ProjectStoreV2;
    const threadCommands = yield* ThreadCommandExecutor.ThreadCommandExecutor;
    const scheduler = yield* KeyedLock.makeRunner<ThreadId>();
    const files =
      yield* Effect.context<Effect.Services<ReturnType<typeof captureReplyImageSources>>>();
    const capture = Effect.fn("ReplyImageCapture.capture")(function* (
      threadId: ThreadId,
      source: NonNullable<ReturnType<typeof imageReplySource>>,
    ) {
      yield* Effect.yieldNow;
      const text = imageReplyText(source);
      if (text === undefined) return;
      const sources = chatMarkdownImageSources(text);
      if (sources.length === 0) return;
      const thread = yield* projections.getThread(threadId);
      if (thread.deletedAt !== null) return;
      const workspaceRoot =
        thread.worktreePath ??
        Option.getOrUndefined(yield* projects.get(thread.projectId))?.workspaceRoot;
      yield* captureReplyImageSources({
        threadId,
        workspaceRoot,
        sources,
        install: (write) =>
          threadCommands.withLock(
            threadId,
            projections
              .getThread(threadId)
              .pipe(
                Effect.flatMap((current) => (current.deletedAt === null ? write : Effect.void)),
              ),
          ),
      }).pipe(Effect.provideContext(files));
    });
    return Effect.fnUntraced(function* (events: ReadonlyArray<OrchestrationV2StoredEvent>) {
      for (const event of events) {
        const source = imageReplySource(event);
        if (source === undefined) continue;
        const { threadId } = event.event;
        yield* scheduler.run(
          threadId,
          capture(threadId, source).pipe(
            Effect.catchCause((cause) =>
              Cause.hasInterruptsOnly(cause)
                ? Effect.interrupt
                : Effect.logWarning("Could not preserve images in the reply.", { threadId, cause }),
            ),
            Effect.interruptible,
          ),
        );
      }
    });
  }),
);
