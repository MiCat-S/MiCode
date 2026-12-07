# Merging upstream T3 Code into MI Code

MI Code merges `upstream/main` (pingdotgg/t3code) into `main` with a merge commit. What MI Code changes on purpose is listed in [README.en.md](../../README.en.md#how-mi-code-differs-from-t3-code) and in `git log --no-merges upstream/main..main`; a merge has to keep all of it working.

## What goes wrong

Textual conflicts are the small part. Upstream changes that merge cleanly can still undo a fork difference, so read the upstream side for these before testing:

- New call sites for T3 Connect, the relay, or telemetry export, and new requests to third-party hosts (icons, favicons, release checks pointing at upstream).
- New user-facing copy that says "T3 Code". MI Code renames it in source, which changes the catalog key (see below).
- Tests that only pass with a relay configured. Skip them when the build has none, as `apps/mobile/src/features/cloud/linkEnvironment.test.ts` does, instead of deleting them.
- Imports of code MI Code removed or reverted.

Keep upstream settings and contract fields even when MI Code has no use for them. MI Code and T3 Code share `~/.t3` by default, and a field MI Code drops is a field it erases for the other app.

Do not delete upstream tests because MI Code does not ship the feature. Measured on the 2026-12-05 merge, every Connect and relay test on the server together ran in under five seconds, and a deleted upstream file conflicts on each later merge.

`apps/mobile-nitro` is upstream's trial app. MI Code does not build or release it and does not port fork changes into it. Its `typecheck` task in `apps/mobile-nitro/vite.config.ts` is removed because it uses the Jira tracker API and other code that MI Code holds out or moved.

## Translation catalogs

The catalogs in `apps/{web,mobile}/src/i18n/translations` conflict on every merge. Merge them per key, taking the side that changed the value since the merge base, then run `vp run i18n:generate` in `apps/web`, `apps/mobile` and `apps/desktop` and `vp fmt` the catalog directories.

A string renamed from "T3 Code" to "MI Code" gets a new key seeded with English in every locale. Copy upstream's translation of the old key into it with the product name replaced. `vp run i18n:check` passes either way, so compare the new keys against `upstream/main`'s catalogs yourself.

## Verifying a merge

The maintainer chose this routine over the full suites, which take about half an hour because the server's tests run one file at a time. On the 2026-12-05 merge the full backend run found nothing the routine below had missed.

1. Take upstream's `pnpm-lock.yaml` and run `vp i`.
2. `vp run typecheck`, `vp run knip:check`, `vp run i18n:check`, and `vp fmt --check` and `vp lint` on the files below.
3. The whole test suite of `packages/shared`, `packages/client-runtime`, `apps/desktop`, `apps/web` (`--project unit`) and `apps/mobile`. Together they take about three minutes.
4. In `apps/server` and the other packages, only the tests beside files that both sides changed. Before the merge commit those are the files that differ from both parents:

   ```sh
   comm -12 <(git diff --name-only HEAD | sort) <(git diff --name-only upstream/main | sort)
   ```

   Add the suites around any upstream change the merge had to adapt rather than take as is.

5. Start `vp run dev`, run a `Replay (dev)` showcase turn through its approval, and open the settings pages the merge touched.

`vp run check:changed` on a staged merge selects several hundred test files and its test step is killed at the default timeout, so run the steps above directly. Run the full `apps/server` suite before a release, or when asked.
