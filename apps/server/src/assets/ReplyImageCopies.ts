import { PROVIDER_SEND_TURN_MAX_IMAGE_BYTES } from "@t3tools/contracts/chatAttachment";
import { type ThreadId } from "@t3tools/contracts/baseSchemas";
import { hostPreviewMimeTypeFromExtension } from "@t3tools/shared/filePreview";
import { classifyMarkdownImageSource } from "@t3tools/shared/markdownLinks";
import { isNetworkPath, normalizeProjectPathForComparison } from "@t3tools/shared/path";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { optionOnNotFound } from "../project/ProjectFaviconResolver.ts";
import { isWithinRoot } from "../workspace/KnownWorkspaces.ts";
import { toHostDrivePath } from "../workspace/hostDrivePath.ts";
import { canonicalPath, resolveCanonicalFile } from "./LocalMediaPaths.ts";
import { openMediaFile, streamMediaFile } from "./MediaFile.ts";

const MAX_BYTES_PER_REPLY = 80n * 1024n * 1024n;
const STAGING_PREFIX = ".copy-";
type InstallCopy<E> = (
  write: Effect.Effect<void, PlatformError.PlatformError>,
) => Effect.Effect<void, E>;

const digestName = Effect.fn("ReplyImageCopies.digestName")(function* (key: string) {
  const digest = yield* Digest.Digest;
  return Hex.encode(yield* digest.digest(Digest.sha256, new TextEncoder().encode(key)));
});

const threadDirectory = Effect.fn("ReplyImageCopies.threadDirectory")(function* (
  threadId: ThreadId,
) {
  const path = yield* Path.Path;
  const { stateDir } = yield* ServerConfig.ServerConfig;
  return path.join(stateDir, ServerConfig.REPLY_IMAGES_DIRECTORY_NAME, yield* digestName(threadId));
});

export function replyImageMimeType(extension: string) {
  const mimeType = hostPreviewMimeTypeFromExtension(extension);
  return mimeType?.startsWith("image/") ? mimeType : null;
}

const copyPath = Effect.fn("ReplyImageCopies.copyPath")(function* (
  threadId: ThreadId,
  original: string,
) {
  const path = yield* Path.Path;
  const threadDir = yield* threadDirectory(threadId);
  const name = yield* digestName(normalizeProjectPathForComparison(original));
  return path.join(threadDir, name);
});

export const findReplyImageCopy = Effect.fn("ReplyImageCopies.find")(function* (
  threadId: ThreadId,
  original: string,
) {
  const target = yield* copyPath(threadId, original);
  return Option.getOrNull(yield* optionOnNotFound(canonicalPath(target)));
});

const stageImage = Effect.fn("ReplyImageCopies.stageImage")(function* (
  threadId: ThreadId,
  original: string,
  imageMimeType: string,
  remainingBytes: bigint,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const canonicalFile = yield* resolveCanonicalFile(original);
  if (!canonicalFile) {
    return yield* Effect.logDebug("Reply image source is unavailable.", {
      threadId,
      path: original,
    });
  }
  if (replyImageMimeType(path.extname(canonicalFile)) !== imageMimeType) return;
  const file = yield* openMediaFile(canonicalFile);
  if (
    !file ||
    file.info.size <= 0n ||
    file.info.size > BigInt(PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) ||
    file.info.size > remainingBytes
  ) {
    return yield* Effect.logDebug("Reply image source is unreadable or exceeds the copy limit.", {
      threadId,
      path: original,
      size: file?.info.size.toString(),
    });
  }
  const stream = streamMediaFile(file, 0n, file.info.size)!;
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const archiveRoot = path.join(stateDir, ServerConfig.REPLY_IMAGES_DIRECTORY_NAME);
  yield* fs.makeDirectory(archiveRoot, { recursive: true, mode: 0o700 });
  const temporary = yield* fs.makeTempFileScoped({
    directory: archiveRoot,
    prefix: STAGING_PREFIX,
  });
  yield* fs.chmod(temporary, 0o600);
  yield* stream.pipe(Stream.run(fs.sink(temporary, { flag: "w" })));
  if ((yield* fs.stat(temporary)).size !== file.info.size) {
    return yield* Effect.logDebug("Reply image source changed during capture.", {
      threadId,
      path: original,
    });
  }
  return { temporary, size: file.info.size };
});

const captureImage = Effect.fn("ReplyImageCopies.captureImage")(function* <E>(
  threadId: ThreadId,
  original: string,
  imageMimeType: string,
  remainingBytes: bigint,
  install: InstallCopy<E>,
) {
  const staged = yield* stageImage(threadId, original, imageMimeType, remainingBytes).pipe(
    Effect.timeout("10 seconds"),
  );
  if (!staged) return;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = yield* copyPath(threadId, original);
  yield* install(
    fs
      .makeDirectory(path.dirname(target), { recursive: true, mode: 0o700 })
      .pipe(Effect.andThen(fs.rename(staged.temporary, target))),
  );
  return staged.size;
}, Effect.scoped);

export const captureReplyImageSources = Effect.fn("ReplyImageCopies.captureSources")(function* <
  E,
>(input: {
  readonly threadId: ThreadId;
  readonly workspaceRoot: string | undefined;
  readonly sources: ReadonlyArray<string>;
  readonly install: InstallCopy<E>;
}) {
  const path = yield* Path.Path;
  const seen = new Set<string>();
  let remainingBytes = MAX_BYTES_PER_REPLY;
  for (const source of input.sources) {
    if (remainingBytes === 0n) break;
    const image = classifyMarkdownImageSource(source, input.workspaceRoot);
    if (image._tag !== "WorkspaceFile") continue;
    const key = normalizeProjectPathForComparison(image.path);
    if (seen.has(key)) continue;
    const original = path.resolve(yield* toHostDrivePath(image.path));
    const mimeType = replyImageMimeType(path.extname(original));
    if (!mimeType) continue;
    if (
      isNetworkPath(image.path) &&
      (!input.workspaceRoot || !isWithinRoot(path, original, input.workspaceRoot))
    ) {
      continue;
    }
    seen.add(key);
    const size = yield* captureImage(
      input.threadId,
      original,
      mimeType,
      remainingBytes,
      input.install,
    ).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Could not save reply image copy.", {
          threadId: input.threadId,
          path: original,
          cause,
        }),
      ),
    );
    if (size !== undefined) remainingBytes -= size;
  }
});

export const removeThreadReplyImages = Effect.fn("ReplyImageCopies.removeThread")(function* (
  threadId: ThreadId,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* fileSystem.remove(yield* threadDirectory(threadId), { force: true, recursive: true });
});

export const removeAbandonedReplyImageCopies = Effect.fn("ReplyImageCopies.removeAbandoned")(
  function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { stateDir } = yield* ServerConfig.ServerConfig;
    const archiveRoot = path.join(stateDir, ServerConfig.REPLY_IMAGES_DIRECTORY_NAME);
    const entries = yield* fs
      .readDirectory(archiveRoot)
      .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed([])));
    for (const name of entries) {
      if (name.startsWith(STAGING_PREFIX)) {
        yield* fs.remove(path.join(archiveRoot, name), { force: true, recursive: true });
      }
    }
  },
);
