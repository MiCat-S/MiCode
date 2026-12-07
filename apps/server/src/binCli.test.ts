// @effect-diagnostics nodeBuiltinImport:off -- Exercises the CLI help in a subprocess.
import * as NodeURL from "node:url";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

it.live("does not advertise upstream triage in MI Code CLI help", () =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const cli = NodeURL.fileURLToPath(new URL("./bin.ts", import.meta.url));
    const help = yield* spawner.string(ChildProcess.make(process.execPath, [cli, "--help"]));
    assert.notMatch(help, /^\s+triage\b/m);
  }).pipe(Effect.provide(NodeServices.layer)),
);
