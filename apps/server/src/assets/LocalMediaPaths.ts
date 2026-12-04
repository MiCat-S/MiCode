import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";

import { makeIsServerInternalPath } from "../auth/serverInternalPaths.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import { realPathWithoutNativeResolver } from "./MediaFile.ts";

// Windows' native realpath returns ENOENT on drives without a mount-manager name
// (some USB and RAM-disk drivers), and UNKNOWN on some FUSE drives (rclone over
// WinFsp), although the file is readable.
export const canonicalPath = Effect.fn("AssetAccess.canonicalPath")(function* (filePath: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.realPath(filePath).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound" || error.reason._tag === "Unknown",
      (error) =>
        realPathWithoutNativeResolver(filePath).pipe(
          Effect.filterOrFail(
            (resolved): resolved is string => resolved !== null,
            () => error,
          ),
        ),
    ),
  );
});

export const resolveCanonicalFile = Effect.fn("AssetAccess.resolveCanonicalFile")(function* (
  filePath: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const canonicalFile = Option.getOrNull(
    yield* ProjectFaviconResolver.optionOnNotFound(canonicalPath(filePath)),
  );
  if (canonicalFile === null) return null;

  const info = yield* ProjectFaviconResolver.optionOnNotFound(fileSystem.stat(canonicalFile));
  if (Option.isNone(info) || info.value.type !== "File") return null;
  const isServerInternalPath = yield* makeIsServerInternalPath;
  return (yield* isServerInternalPath(canonicalFile)) ? null : canonicalFile;
});
