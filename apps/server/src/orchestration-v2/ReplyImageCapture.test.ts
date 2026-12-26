import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { MessageId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { type ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  type OrchestrationV2AppThread,
  type OrchestrationV2DomainEvent,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { findReplyImageCopy } from "../assets/ReplyImageCopies.ts";
import * as ServerConfig from "../config.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as EventSink from "./EventSink.ts";
import * as EventStore from "./EventStore.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProjectStore from "./ProjectStore.ts";
import * as ProviderEventIngestor from "./ProviderEventIngestor.ts";
import * as ReplyImageCapture from "./ReplyImageCapture.ts";
import * as ThreadCommandExecutor from "./ThreadCommandExecutor.ts";

const layerTestDatabase = SqlitePersistence.layerMemory;
const layerTestStores = Layer.mergeAll(
  EventStore.layer,
  ProjectionStore.layer.pipe(Layer.provide(NodeCrypto.layer)),
  ProjectStore.layer,
).pipe(Layer.provide(layerTestDatabase));

const layerGit = GitVcsDriver.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "reply-image-git-" })),
);

const modelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "gpt-5.4",
} satisfies ModelSelection;
const CODEX_DRIVER = ProviderDriverKind.make("codex");

const threadCreatedEvent = Effect.fn("threadCreatedEvent")(function* (now: DateTime.Utc) {
  const idAllocator = yield* IdAllocator.IdAllocatorV2;
  const projectId = yield* idAllocator.allocate.project({ fixtureName: "reply-image-capture" });
  const threadId = yield* idAllocator.allocate.thread({
    fixtureName: "reply-image-capture",
    projectId,
  });
  const thread: OrchestrationV2AppThread = {
    createdBy: "user",
    creationSource: "web",
    id: threadId,
    projectId,
    title: "Reply image capture",
    providerInstanceId: modelSelection.instanceId,
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    branchPullRequest: null,
    activeOrderKey: null,
    activeProviderThreadId: idAllocator.derive.providerThread({
      driver: CODEX_DRIVER,
      nativeThreadId: "native-thread",
    }),
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    lastVisitedAt: null,
    deletedAt: null,
  };
  return {
    id: yield* idAllocator.allocate.event({ threadId }),
    type: "thread.created",
    threadId,
    occurredAt: now,
    payload: thread,
  } satisfies OrchestrationV2DomainEvent;
});

it.effect.each([
  "standalone",
  "batch",
  "finalization",
  "send_to_user",
  "send_to_user JSON",
] as const)("copies a committed %s reply without blocking thread commands", (kind) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "t3-reply-image-source-" });
    const imagePath = path.join(directory, "screenshot.png");
    const importedImagePath = path.join(directory, "imported.png");
    const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    yield* fs.writeFile(imagePath, imageBytes);
    yield* fs.writeFile(importedImagePath, imageBytes);
    const readStarted = yield* Deferred.make<void>();
    const releaseRead = yield* Deferred.make<void>();
    const installed = yield* Deferred.make<void>();
    // Holds the copy's read open, so the test can show thread commands still run meanwhile.
    const observedFs = FileSystem.FileSystem.of({
      ...fs,
      realPath: (requested) =>
        requested === imagePath
          ? Deferred.succeed(readStarted, undefined).pipe(
              Effect.andThen(Deferred.await(releaseRead)),
              Effect.andThen(fs.realPath(requested)),
            )
          : fs.realPath(requested),
      rename: (from, to) =>
        fs.rename(from, to).pipe(Effect.tap(() => Deferred.succeed(installed, undefined))),
    });
    const capturingSink = EventSink.layer.pipe(
      Layer.provide(
        ReplyImageCapture.layer.pipe(
          Layer.provide(Layer.succeed(FileSystem.FileSystem, observedFs)),
        ),
      ),
    );
    const testLayer = Layer.merge(
      capturingSink,
      ProviderEventIngestor.layer.pipe(Layer.provide(capturingSink)),
    ).pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          layerTestStores,
          layerTestDatabase,
          ThreadCommandExecutor.layer,
          IdAllocator.layer,
          ProviderInstanceRegistry.layerEmpty,
          layerGit,
        ),
      ),
    );
    yield* Effect.gen(function* () {
      const now = yield* DateTime.now;
      const eventSink = yield* EventSink.EventSinkV2;
      const ingestor = yield* ProviderEventIngestor.ProviderEventIngestorV2;
      const idAllocator = yield* IdAllocator.IdAllocatorV2;
      const threadCommands = yield* ThreadCommandExecutor.ThreadCommandExecutor;
      const threadEvent = yield* threadCreatedEvent(now);
      const { threadId } = threadEvent;
      yield* eventSink.write({ events: [threadEvent] });
      const providerSessionId = yield* idAllocator.allocate.providerSession({
        providerInstanceId: modelSelection.instanceId,
        threadId,
      });
      const text = `![screenshot](<${imagePath.replaceAll("\\", "/")}>)`;
      const message = {
        createdBy: "agent",
        creationSource: "provider",
        id: MessageId.make("message:reply-with-image"),
        threadId,
        runId: null,
        nodeId: null,
        role: "assistant",
        text,
        attachments: [],
        createdAt: now,
        updatedAt: now,
      } as const;
      const importedId = yield* idAllocator.allocate.event({ threadId });
      yield* eventSink.write({
        events: [
          {
            id: importedId,
            threadId,
            occurredAt: now,
            type: "message.updated",
            payload: {
              ...message,
              id: MessageId.make("message:imported-with-image"),
              creationSource: "server",
              text: `![imported](<${importedImagePath.replaceAll("\\", "/")}>)`,
              streaming: false,
            },
          },
        ],
      });
      const publish = (streaming: boolean) =>
        ingestor.ingestNormalized({
          providerSessionId,
          providerInstanceId: modelSelection.instanceId,
          threadId,
          event: {
            type: "message.updated",
            driver: CODEX_DRIVER,
            message: { ...message, streaming },
          },
        });
      yield* publish(true);
      assert.isNull(yield* findReplyImageCopy(threadId, imagePath));
      const id = yield* idAllocator.allocate.event({ threadId });
      if (kind === "send_to_user" || kind === "send_to_user JSON") {
        yield* eventSink.write({
          events: [
            {
              id,
              threadId,
              occurredAt: now,
              type: "turn-item.updated",
              payload: {
                id: TurnItemId.make("item:reply-with-image"),
                threadId,
                runId: null,
                nodeId: null,
                providerThreadId: null,
                providerTurnId: null,
                nativeItemRef: null,
                parentItemId: null,
                ordinal: 1,
                status: "completed",
                title: null,
                type: "dynamic_tool",
                toolName: "mcp__t3-code__send_to_user",
                input: { message: text },
                output:
                  kind === "send_to_user"
                    ? { sentMessage: text }
                    : JSON.stringify({ sentMessage: text }).replace("![", "\\u0021\\u005b"),
                startedAt: now,
                completedAt: now,
                updatedAt: now,
              },
            },
          ],
        });
      } else if (kind === "finalization") {
        yield* eventSink.write({
          events: [
            {
              id,
              threadId,
              occurredAt: now,
              type: "message.updated",
              payload: { ...message, streaming: false },
            },
          ],
        });
      } else {
        yield* kind === "batch" ? eventSink.withProviderBatch(publish(false)) : publish(false);
      }
      yield* Deferred.await(readStarted);
      yield* threadCommands.withLock(threadId, Deferred.succeed(releaseRead, undefined));
      yield* Deferred.await(installed);
      assert.isNull(yield* findReplyImageCopy(threadId, importedImagePath));
      yield* fs.remove(imagePath);
      const copy = yield* findReplyImageCopy(threadId, imagePath);
      if (copy === null) throw new Error("Missing reply image copy");
      assert.deepEqual(yield* fs.readFile(copy), Buffer.from(imageBytes));
    }).pipe(Effect.provide(testLayer));
  }).pipe(Effect.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer))),
);
