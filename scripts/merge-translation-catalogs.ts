#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/cli/Command";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { vitePlusCommand } from "./check-changed-command.ts";

const apps = ["apps/web", "apps/mobile", "apps/desktop"];
const catalogDir = (app: string) => `${app}/src/i18n/translations`;
const catalog = Schema.fromJsonString(Schema.JsonObject);
const decodeCatalog = Schema.decodeUnknownEffect(catalog);
const encodeCatalog = Schema.encodeEffect(catalog);
const decodeMessage = Schema.decodeSync(Schema.fromJsonString(Schema.Json));

class CatalogMergeError extends Schema.TaggedError<CatalogMergeError>()("CatalogMergeError", {
  message: Schema.String,
}) {}

const run = Effect.fn("i18n.run")(function* (command: string, args: string[], cwd = ".") {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner.spawn(ChildProcess.make(command, args, { cwd, stderr: "inherit" }));
  const output = yield* child.stdout.pipe(Stream.decodeText(), Stream.mkString);
  const code = yield* child.exitCode;
  if (code !== 0) {
    return yield* new CatalogMergeError({
      message: `${command} ${args.join(" ")} exited ${code}\n${output}`,
    });
  }
  return output;
}, Effect.scoped);

const readTree = Effect.fn("i18n.readTree")(function* (ref: string) {
  const files = yield* run("git", [
    "ls-tree",
    "-r",
    "--name-only",
    ref,
    "--",
    ...apps.map(catalogDir),
  ]);
  const catalogs = new Map<string, Schema.JsonObject>();
  for (const file of files.split("\n").filter((name) => name.endsWith(".json"))) {
    catalogs.set(file, yield* decodeCatalog(yield* run("git", ["show", `${ref}:${file}`])));
  }
  return catalogs;
});

function rebrand(message: Schema.Json) {
  return decodeMessage(JSON.stringify(message).replaceAll("T3 Code", "MI Code"));
}

function renamedKeys(source: Schema.JsonObject, upstream: Schema.JsonObject) {
  const renamed = new Map<string, string[]>();
  for (const [oldKey, text] of Object.entries(upstream)) {
    if (!JSON.stringify(text).includes("T3 Code")) continue;
    const branded = rebrand(text);
    for (const [key, current] of Object.entries(source)) {
      if (!(key in upstream) && Equal.equals(current, branded)) {
        renamed.set(key, [...(renamed.get(key) ?? []), oldKey]);
      }
    }
  }
  return renamed;
}

const display = (value: Schema.Json | undefined) =>
  value === undefined ? "<deleted>" : JSON.stringify(value);

export function mergeCatalog(
  base: Schema.JsonObject,
  ours: Schema.JsonObject,
  theirs: Schema.JsonObject,
  source: Schema.JsonObject,
  renamed: ReadonlyMap<string, string[]>,
) {
  const result: Record<string, Schema.Json> = {};
  const conflicts: string[] = [];
  const missing: string[] = [];
  const markers = new Map<string, (comma: string) => string>();
  const selected: Record<string, Schema.Json | undefined> = {};
  for (const key of Object.keys({ ...ours, ...theirs })) {
    const before = base[key];
    const local = ours[key];
    const upstream = theirs[key];
    const localChanged = !Equal.equals(local, before);
    if (localChanged && !Equal.equals(local, upstream) && !Equal.equals(upstream, before)) {
      const targets = [...renamed]
        .filter(([, keys]) => keys.includes(key))
        .map(([target]) => target);
      conflicts.push(
        `${[key, ...targets].join(" → ")} HEAD ${display(local)} vs MERGE_HEAD ${display(upstream)}`,
      );
      if (source[key] !== undefined) {
        markers.set(
          key,
          (comma) =>
            `<<<<<<< HEAD\n  "${key}": ${display(local)}${comma}\n=======\n  "${key}": ${display(upstream)}${comma}\n>>>>>>> MERGE_HEAD`,
        );
      }
      if (local !== undefined && upstream !== undefined) continue;
    }
    // GT decides which keys survive. A deleted key can still supply a translation after a rename.
    selected[key] = localChanged && local !== undefined ? local : (upstream ?? local);
  }
  for (const [key, english] of Object.entries(source)) {
    if (markers.has(key)) {
      result[key] = null;
      continue;
    }
    let value = selected[key];
    const candidates = renamed.get(key)?.filter((old) => selected[old] !== undefined) ?? [];
    const oldKey = candidates[0];
    if (oldKey !== undefined) {
      const previous = base[oldKey];
      const translated = rebrand(selected[oldKey]!);
      if (
        value === undefined ||
        Equal.equals(value, english) ||
        (previous !== undefined && Equal.equals(value, rebrand(previous)))
      ) {
        if (candidates.every((old) => Equal.equals(translated, rebrand(selected[old]!)))) {
          value = translated;
        } else {
          conflicts.push(
            `${key} has different translations for the original copy: ${candidates.map((old) => `${old} ${display(selected[old])}`).join(", ")}`,
          );
        }
      }
    }
    if (value === undefined) missing.push(key);
    result[key] = value === undefined ? english : value;
  }
  return { result, conflicts, missing, markers };
}

// GT determines which keys survived the source merge. Work outside the checkout until all apps pass.
const generate = Effect.fn("i18n.generate")(function* (
  app: string,
  temp: string,
  seed: Schema.JsonObject,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const node = yield* HostProcess.ExecutablePath;
  const dir = path.join(temp, app);
  const config = yield* decodeCatalog(yield* fs.readFileString(`${app}/gt.config.json`));
  const configPath = path.join(dir, "gt.config.json");
  yield* fs.makeDirectory(dir, { recursive: true });
  yield* fs.writeFileString(
    configPath,
    yield* encodeCatalog({
      ...config,
      files: { gt: { output: path.join(dir, "[locale].json") } },
    }),
  );
  yield* fs.writeFileString(path.join(dir, "en.json"), yield* encodeCatalog(seed));
  const args = ["node_modules/gt/bin/main.js", "generate", "--config", configPath];
  yield* run(node, args, app);
  // generate can succeed after skipping an unreadable source file. --check reports that as an error.
  yield* run(node, [...args, "--check"], app);
  yield* fs.remove(configPath);
  return dir;
});

export const mergeTranslations = Effect.fn("i18n.mergeTranslations")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const baseRef = (yield* run("git", ["merge-base", "HEAD", "MERGE_HEAD"])).trim();
  const base = yield* readTree(baseRef);
  const ours = yield* readTree("HEAD");
  const theirs = yield* readTree("MERGE_HEAD");
  const temp = yield* fs.makeTempDirectoryScoped({ prefix: "mi-i18n-" });
  const writes = [];
  const conflicts: string[] = [];
  for (const app of apps) {
    const dir = catalogDir(app);
    const en = `${dir}/en.json`;
    const upstream = theirs.get(en);
    if (!upstream) return yield* new CatalogMergeError({ message: `Missing MERGE_HEAD:${en}` });
    const output = yield* generate(app, temp, { ...upstream, ...ours.get(en) });
    const source = yield* decodeCatalog(yield* fs.readFileString(path.join(output, "en.json")));
    const renamed = renamedKeys(source, upstream);
    const missing = new Map<string, string[]>();
    const names = yield* fs.readDirectory(output);
    for (const name of yield* fs.readDirectory(dir)) {
      if (name.endsWith(".json") && !names.includes(name)) {
        conflicts.push(
          `${dir}/${name} is no longer generated. Review the locale removal manually.`,
        );
      }
    }
    for (const name of names) {
      const file = `${dir}/${name}`;
      const scratch = path.join(output, name);
      const merged = mergeCatalog(
        base.get(file) ?? {},
        ours.get(file) ?? {},
        theirs.get(file) ?? {},
        source,
        renamed,
      );
      conflicts.push(...merged.conflicts.map((line) => `${file} ${line}`));
      if (file !== en) {
        yield* fs.writeFileString(scratch, yield* encodeCatalog(merged.result));
        for (const key of merged.missing) {
          missing.set(key, [...(missing.get(key) ?? []), name.slice(0, -5)]);
        }
      }
      writes.push({ file, scratch, markers: merged.markers });
    }
    for (const [key, locales] of missing) {
      yield* Console.warn(
        `${app} needs translation: ${key} ${display(source[key])} (${locales.join(", ")})`,
      );
    }
  }
  yield* run(...vitePlusCommand(["fmt", "--write", temp]));
  const dirs = apps.map(catalogDir);
  const changes = yield* run("git", ["diff", "--name-only", "AUTO_MERGE", "--", ...dirs]);
  const untracked = yield* run("git", ["ls-files", "--others", "--", ...dirs]);
  if (changes || untracked) {
    return yield* new CatalogMergeError({
      message: `Catalogs edited since Git's merge. Refusing to overwrite:\n${changes}${untracked}`,
    });
  }
  for (const { file, scratch, markers } of writes) {
    const data = yield* fs.readFileString(scratch);
    yield* fs.writeFileString(
      file,
      data.replace(
        /^  "([^"]+)": null(,?)$/gm,
        (line: string, key: string, comma: string) => markers.get(key)?.(comma) ?? line,
      ),
    );
  }
  yield* Console.log(`Merged ${writes.length} catalogs. Review before staging.`);
  if (conflicts.length > 0) {
    return yield* new CatalogMergeError({
      message: `Review these catalog conflicts (${conflicts.length}):\n${conflicts.join("\n")}`,
    });
  }
}, Effect.scoped);

if (import.meta.main) {
  Command.run(
    Command.make("i18n:merge", {}, () => mergeTranslations()),
    { version: "0.0.0" },
  ).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
}
