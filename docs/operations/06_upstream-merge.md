# Merging upstream T3 Code into MI Code

MI Code merges `upstream/main` (pingdotgg/t3code) into `main` with a merge commit. What MI Code changes on purpose is listed in [README.en.md](../../README.en.md#how-mi-code-differs-from-t3-code) and in `git log --no-merges upstream/main..main`; a merge has to keep all of it working.

## What goes wrong

Textual conflicts are the small part. Upstream changes that merge cleanly can still undo a fork difference, so read the upstream side for these before testing:

- New call sites for T3 Connect, the relay, or telemetry export, and new requests to third-party hosts (icons, favicons, release checks pointing at upstream).
- New user-facing copy that says "T3 Code". MI Code renames it in source, which changes the catalog key (see below).
- New or changed artwork that draws the T3 mark, which no text search finds. Look at every image the merge adds or changes. The iOS launch image (`apps/mobile/assets/splash`) is the first frame of the welcome animation, so change it together with `mark.png` in `apps/mobile/assets/welcome-motion`.
- Tests that only pass with a relay configured. Skip them when the build has none, as `apps/mobile/src/features/cloud/linkEnvironment.test.ts` does, instead of deleting them.
- Imports of code MI Code removed or reverted.
- Workflows and their helper scripts that MI Code deleted, added back or changed by upstream (see [Workflows](#workflows)).

Keep upstream settings and contract fields even when MI Code has no use for them. MI Code and T3 Code share `~/.t3` by default, and a field MI Code drops is a field it erases for the other app.

Do not delete upstream tests because MI Code does not ship the feature. Measured on the 2026-12-05 merge, every Connect and relay test on the server together ran in under five seconds, and a deleted upstream file conflicts on each later merge.

`apps/mobile-nitro` is upstream's trial app. MI Code does not build or release it and does not port fork changes into it. `vp run check` skips it through the lint `ignorePatterns` in the root `vite.config.ts`, because it uses the Jira tracker API and other code that MI Code holds out or moved.

## Translation catalogs

Start the merge with `git merge --no-commit upstream/main` so you can check catalogs even when Git reports no conflicts. Resolve source and GT config conflicts and rename "T3 Code" in the source first. Before editing any catalogs, run `vp run i18n:merge` once at the repo root. It needs the default Git merge strategy's `AUTO_MERGE` snapshot and refuses to overwrite later catalog edits.

The command compares the merge base, `HEAD` and `MERGE_HEAD` by key in web, mobile and desktop. GT regenerates the keys from the merged source. An exact "T3 Code" to "MI Code" rename carries over the translation of the old key with the name replaced, keeping custom MI translations. Shared keys keep upstream order to reduce conflicts on the next merge.

The command leaves staging to you. A nonzero exit after writing catalogs lists conflicting paths, keys and both values. Resolve conflict markers for keys still in use. For removed keys, check the source decision and any replacement key listed. Review ambiguous rename matches and translate every listed English seed. `i18n:check` cannot tell a seed from a finished translation.

```sh
vp fmt --write apps/{web,mobile,desktop}/src/i18n/translations
vp run i18n:check
git add apps/{web,mobile,desktop}/src/i18n/translations
```

## Workflows

GitHub hosts MI Code's source and release binaries. [CNB](../../.cnb.yml) runs the checks. Remove all incoming GitHub workflows **before pushing** the merge, including files that Git reports as deleted here and modified upstream.

```sh
git rm -r -f --ignore-unmatch -- .github/workflows
```

Read upstream's changes to `ci.yml` before discarding it. Port new checks to `.cnb.yml` and tools to [the CI image](../../.ide/Dockerfile). The CNB lint job rejects tracked workflows and PR assets, but a GitHub push could already have started an incoming workflow. Keep scripts still used by CNB or [desktop releases](./07_cnb.md). Knip needs entries for scripts invoked directly from CNB.

## Verifying a merge

1. Take upstream's `pnpm-lock.yaml`, run `vp i`, and check the files that changed on both sides. Before the merge commit, list them with the following command.

   ```sh
   comm -12 <(git diff --name-only HEAD | sort) <(git diff --name-only upstream/main | sort)
   ```

2. Commit the merge locally. Push a snapshot to a temporary branch on the private CNB mirror. The [sync script](../../.ide/sync.sh) reads the committed tree, omits `.repos` and preserves CNB's independent history.

   ```sh
   branch=sync/upstream-$(date +%Y%m%d)
   .ide/sync.sh "$branch"
   cnb build get-build-logs --repo mimibestapi/micode --event push --page-size 5
   ```

   Match the pushed commit to `eventUrl` and open its `buildLogUrl`. Fix failures, commit and sync again. Use the same flow with `ci/<name>` for a CI change. Do not rerun the full suites locally.

3. Run a Replay (dev) showcase turn through approval and open the settings pages the merge touched.
4. Push the verified merge to GitHub `main`, then run `.ide/sync.sh` without a branch to update CNB `main`. Check the main build and remove the temporary CNB branch.

   ```sh
   git push https://cnb.cool/mimibestapi/micode.git --delete "$branch"
   ```

`vp run check:changed` on a staged merge selects several hundred tests and can time out. Use the CNB run above for that merge.
