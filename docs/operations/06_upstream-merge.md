# Merging upstream T3 Code into MI Code

MI Code merges `upstream/main` (pingdotgg/t3code) into `main` with a merge commit. What MI Code changes on purpose is listed in [README.en.md](../../README.en.md#how-mi-code-differs-from-t3-code) and in `git log --no-merges upstream/main..main`; a merge has to keep all of it working.

## What goes wrong

Textual conflicts are the small part. Upstream changes that merge cleanly can still undo a fork difference, so read the upstream side for these before testing:

- New call sites for T3 Connect, the relay, or telemetry export, and new requests to third-party hosts (icons, favicons, release checks pointing at upstream).
- New user-facing copy that says "T3 Code". MI Code renames it in source, which changes the catalog key (see below).
- Tests that only pass with a relay configured. Skip them when the build has none, as `apps/mobile/src/features/cloud/linkEnvironment.test.ts` does, instead of deleting them.
- Imports of code MI Code removed or reverted.
- Workflows and their helper scripts that MI Code deleted, added back or changed by upstream (see [Workflows](#workflows)).

Keep upstream settings and contract fields even when MI Code has no use for them. MI Code and T3 Code share `~/.t3` by default, and a field MI Code drops is a field it erases for the other app.

Do not delete upstream tests because MI Code does not ship the feature. Measured on the 2026-12-05 merge, every Connect and relay test on the server together ran in under five seconds, and a deleted upstream file conflicts on each later merge.

`apps/mobile-nitro` is upstream's trial app. MI Code does not build or release it and does not port fork changes into it. `vp run check` skips it through the lint `ignorePatterns` in the root `vite.config.ts`, because it uses the Jira tracker API and other code that MI Code holds out or moved.

## Translation catalogs

The catalogs in `apps/{web,mobile}/src/i18n/translations` conflict on every merge. Merge them per key, taking the side that changed the value since the merge base, then run `vp run i18n:generate` in `apps/web`, `apps/mobile` and `apps/desktop` and `vp fmt` the catalog directories.

A string renamed from "T3 Code" to "MI Code" gets a new key seeded with English in every locale. Copy upstream's translation of the old key into it with the product name replaced. `vp run i18n:check` passes either way, so compare the new keys against `upstream/main`'s catalogs yourself.

## Workflows

MI Code keeps three files in `.github/workflows`: its own `micode-ci.yml` and `micode-windows.yml`, and upstream's `release-desktop.yml`, which the Windows build calls. Upstream's other workflows need Blacksmith runners, T3 secrets or T3's release channels. One that arrives with a merge is enabled, and GitHub starts it on the first push that carries it, so delete them before the merge is pushed anywhere:

```sh
git ls-files .github/workflows | sort -u | grep -v -E '/(micode-ci|micode-windows|release-desktop)\.yml$' | xargs -r git rm -f
```

A workflow MI Code deleted and upstream changed stops the merge as a delete/modify conflict; the command resolves those too. The Lint job of MI Code CI fails when any other file is in the directory, but by then GitHub has already started what the file asked for.

- A change to upstream's `ci.yml` in that list is the cue to read it: `micode-ci.yml` copies its job bodies, and a new check upstream added there has to be ported by hand.
- The scripts and tests that only the deleted workflows used are deleted with them. Delete one again when `vp run knip:check` reports it unused or when its test reads a workflow that is gone.
- Upstream's [release runbook](./03_release.md) and performance docs still describe the deleted workflows.

## Verifying a merge

MI Code CI runs every suite on GitHub's runners in five to eight minutes, so a merge is verified there before it reaches `main`. Do not run the full suites locally: they take about half an hour, because the server's tests run one file at a time.

1. Take upstream's `pnpm-lock.yaml` and run `vp i`.
2. Run the checks that fail fast: `vp run check` (format, lint and types for the whole workspace), `vp run knip:check` and `vp run i18n:check`. When `vp run check` is noisy, pass it the files both sides changed first. Before the merge commit those are the files that differ from both parents:

   ```sh
   comm -12 <(git diff --name-only HEAD | sort) <(git diff --name-only upstream/main | sort)
   ```

3. Commit the merge and push it to a `sync/` branch, where CI runs but nothing else reads it:

   ```sh
   git push origin HEAD:refs/heads/sync/upstream-$(date +%Y%m%d)
   gh run list -R MiCat-S/MiCode --workflow "MI Code CI" --limit 3
   gh run view -R MiCat-S/MiCode <run-id> --log-failed
   ```

   Fix what fails and push again until the run is green.

4. Start `vp run dev`, run a `Replay (dev)` showcase turn through its approval, and open the settings pages the merge touched.
5. Push `main` and delete the `sync/` branch.

`vp run check:changed` on a staged merge selects several hundred test files and its test step is killed at the default timeout, so run the steps above directly.
