# MI Code on CNB

GitHub holds the source and release files. The private CNB project `mimibestapi/micode` runs checks and builds release binaries. Keep the Apple SDKs and release image private. Keep signing identities and provisioning profiles on the Mac.

## Sync and check a commit

After pushing GitHub `main`, run these commands in that checkout with Git and the CNB CLI authenticated.

```sh
.ide/sync.sh
cnb build get-build-logs --repo mimibestapi/micode --event push --page-size 5
```

The [sync script](../../.ide/sync.sh) copies committed `HEAD` without `.repos`. It preserves CNB history and records the GitHub commit in the mirror commit subject. An unchanged tree skips the push. For a trial use `.ide/sync.sh ci/<name>` or [the merge procedure](./06_upstream-merge.md#verifying-a-merge).

Match the pushed CNB commit to `eventUrl` and open `buildLogUrl`. [MI Code CI](../../.cnb.yml) starts on each CNB push to `main`, `ci/**` or `sync/**`. The [CI image](../../.ide/Dockerfile) includes Git, Chromium and the mobile linters. CNB caches the image and the package, Electron and Vitest downloads. The first build after a tool version change can take longer.

```sh
cnb build get-build-status --repo mimibestapi/micode --sn "$sn"
cnb build build-runner-download-log --repo mimibestapi/micode --pipelineId "$sn-001"
```

The second command prints a local file path. It includes live output while a stage is still running. The last stage prints the transfer and wire reports. A failed run prints available reports and desktop logs.

### Constraints on the checks

All eight jobs share one checkout and one machine. Seven run at once and compete for CPU. Web runs after them, because its browser tests time out under that load.

- CNB stops the other jobs when one fails. Each job therefore sets `allowFailure` and ends by writing `.t3/passed/<job>`, and the next stage fails the build unless every marker exists. A new job needs its marker in that list, or its failure goes unnoticed.
- Each parallel job caps its test workers with `VITEST_MAX_WORKERS`. Without it, every suite starts one per core.
- The marketing site, `apps/mobile-nitro`, upstream's relay, status page and task cache, the evals, the GitHub release scripts and the route failover benchmark are not tested, because MI Code does not ship or use them. Their files stay in the tree so that upstream merges do not conflict.
- Do not start a process while a Vite config loads. On Linux the next `vp run` command can then finish without `vp` noticing. The job prints nothing more until CNB stops it at its timeout.
- Tests have to wait for the event they depend on, such as a resolved promise or a child's first output. A wait of a second passes alone and fails when all jobs run.
- The CI image compiles its own Git. Content search needs it built with PCRE, which the image build checks.

When a failure only happens on CNB, debug it in a disposable workspace on the CI image from a temporary branch. Full runs cost far more quota. Delete the workspace and branch afterwards.

A full run takes about 14 minutes on 24 cores, or 20,000 core-seconds. A machine with a warm cache saves four of them. `get-quota` shows the monthly allowance, where `free` is the part without charge, not what remains. Subtract the usage that `get-volume` reports.

```sh
cnb charge get-quota --slug mimibestapi
cnb charge get-volume --slug mimibestapi
```

## Open a release workspace

Check the remaining free quota as above. Start a fresh workspace on the verified revision. Get its SSH address from the workspace details. Stop the workspace after collecting the artifacts.

```sh
cnb workspace start-workspace --repo mimibestapi/micode --branch main
cnb workspace get-workspace-detail --repo mimibestapi/micode --sn "$workspace"
# After the release
cnb workspace workspace-stop --sn "$workspace"
```

The `vscode` event selects the private `release-tools:node26-xcode27.3` image. It holds Node, pnpm, Rust targets, cargo-xwin, Electron downloads, Swift, Apple SDKs, Android SDK/NDK, JDK, Gradle and CocoaPods. When upgrading tools, build a new private image from the tool directories alone, test it in an empty workspace and update the image in `.cnb.yml`. Never snapshot an authenticated workspace or a whole home directory.

Run the following in Bash on CNB. Check `git log` against the intended GitHub revision and use the same source on the signing Mac. Use a disposable build checkout for the staging edits below.

```sh
set -eu
cd /workspace
git log -1 --format=%s
export PATH="$PWD/node_modules/.bin:/root/.cargo/bin:/opt/swift/usr/bin:$PATH"
export T3CODE_TELEMETRY_CHANNEL=dev
pnpm install --frozen-lockfile
version=$(node -p 'require("./apps/desktop/package.json").version')
out=$(mktemp -d)
vp run build:desktop:bundle
```

The desktop packager reads `git rev-parse --short=12 HEAD` for About. In the disposable checkout, set `commitHash` in [the packager](../../scripts/build-desktop-artifact.ts) to the first 12 characters of the GitHub revision in the mirror subject. Do this before staging either platform. Keep the release commit unchanged.

## Windows x64 with WSL

Build and smoke-test the Linux runtime first. The Windows installer embeds that exact archive and the Windows resource monitor.

```sh
manifest=native/resource-monitor/Cargo.toml
node apps/server/scripts/cli.ts build-exe
cargo build --locked --release --manifest-path "$manifest" --target x86_64-unknown-linux-gnu
install -Dm755 native/resource-monitor/target/x86_64-unknown-linux-gnu/release/t3-resource-monitor \
  "$out/monitor/linux-x64/t3-resource-monitor"
node scripts/build-cli-archive.ts --platform linux --arch x64 --version "$version" \
  --resource-monitor-dir "$out/monitor" --output-dir "$out/cli"
wsl="$out/cli/t3-$version-linux-x64.tar.gz"
node scripts/smoke-cli-archive.ts --archive "$wsl" --expect-version "$version"
cargo xwin build --locked --release --manifest-path "$manifest" --target x86_64-pc-windows-msvc
T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=true vp run dist:desktop:artifact \
  --platform win --target nsis --arch x64 --build-version "$version" --skip-build \
  --wsl-runtime "$wsl" --output-dir "$out/windows"
```

Check the NSIS payload with `7z`, including the bundled WSL archive and Windows helpers. Collect the unsigned `.exe`, `.exe.blockmap` and `latest.yml`. Running the installer and testing updates require Windows.

## macOS arm64

### Compile on CNB

The resource monitor and modifier helper target macOS 11. Apple Speech needs macOS 26. Use the SDK's Swift libraries and the Linux host's linker.

```sh
mkdir -p "$out/mac"
export SDKROOT=/opt/apple/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX27.3.sdk
export darwin=/opt/apple/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib
export ld64="$(rustc --print sysroot)/lib/rustlib/x86_64-unknown-linux-gnu/bin/gcc-ld/ld64.lld"
cat > "$out/clang-mac" <<'SH'
#!/bin/sh
exec /opt/swift/usr/bin/clang -target arm64-apple-macos11 -isysroot "$SDKROOT" \
  -resource-dir "$darwin/clang/21" -mlinker-version=1000 --ld-path="$ld64" "$@"
SH
chmod +x "$out/clang-mac"
CC_aarch64_apple_darwin=/opt/swift/usr/bin/clang AR_aarch64_apple_darwin=llvm-ar \
  CARGO_TARGET_AARCH64_APPLE_DARWIN_LINKER="$out/clang-mac" cargo build --locked --release \
  --manifest-path native/resource-monitor/Cargo.toml --target aarch64-apple-darwin
"$out/clang-mac" -std=c11 -O2 -framework ApplicationServices -framework CoreFoundation \
  -framework CoreGraphics native/mac-modifier-pair/main.c -o "$out/mac/t3-mac-modifier-pair"
swiftc -O -swift-version 5 -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDKROOT" \
  -resource-dir "$darwin/swift" -module-cache-path "$out/mac/ModuleCache" \
  -module-name t3_apple_speech -emit-object -whole-module-optimization native/apple-speech/*.swift \
  -o "$out/mac/speech.o"
"$out/clang-mac" -target arm64-apple-macos26.0 "$out/mac/speech.o" \
  -L"$SDKROOT/usr/lib/swift" -L"$darwin/swift/macosx" -lswiftCore \
  -framework AVFoundation -framework Foundation -framework Speech -Wl,-rpath,/usr/lib/swift \
  -o "$out/mac/t3-apple-speech"
unset SDKROOT
```

### Stage the app on CNB

The standard Mac packager expects Xcode. For the Linux build, make the following changes in a temporary copy of `scripts/build-desktop-artifact.ts` alongside the original. The copy still runs the production dependency install, native module staging and pruning.

1. Replace `stageAppleSpeech` and `stageMacModifierPair` with copies of the two binaries into `stageResourcesDir/apple-speech/t3-apple-speech` and `stageResourcesDir/mac-modifier-pair/t3-mac-modifier-pair`. Preserve executable bits and do this before copying to `prod-resources`.
2. Supply the output of `stageMacIcons` and `stageDesktopDmgBackground` directly. Use `assets/prod/black-macos-1024.png` for `icon.png` (512 square) and `icon.icns` (the normal and Retina sizes in `generateMacIconSet`). Render `dmg/dmg-background-latest.svg` to adjacent `.png` and `@2x.png` files at 640×432 and 1280×864. Use Sharp on Linux or prepare these resources on the Mac with `sips` and `iconutil`.
3. Set `buildConfig.npmRebuild = false`, `mac.identity = null` and `electronFuses.resetAdHocDarwinSignature = false`. Use `vp install --prod --ignore-scripts` with the existing Darwin arm64 architecture settings. Stop just before the electron-builder environment setup and print `stageAppDir`.

```sh
T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=true node scripts/.cnb-stage-arm64.ts \
  --platform mac --target dmg --arch arm64 --build-version "$version" \
  --output-dir "$out/mac" --skip-build --keep-stage
# Set stageAppDir to the printed path.
CSC_IDENTITY_AUTO_DISCOVERY=false vp exec --filter @t3tools/desktop -- \
  electron-builder --projectDir "$stageAppDir" --mac zip --arm64 --publish never
```

The ZIP target writes `app-update.yml` into the app. A directory-only build skips it. Discard the unsigned ZIP. Use `rsync -rlptc` to preserve symlinks and file modes when copying the following paths from `stageAppDir` into a fresh folder on the Mac.

| CNB path                            | Mac path                            |
| ----------------------------------- | ----------------------------------- |
| `package.json`                      | `project/package.json`              |
| `apps/desktop/resources/`           | `project/apps/desktop/resources/`   |
| `dist/mac-arm64/MI Code (Beta).app` | `dist/mac-arm64/MI Code (Beta).app` |

### Sign and package on the Mac

Set `work` to that folder. Run from the matching repository root on Apple Silicon. Apply temporary ad hoc signatures so the app can generate its server cache before the final signature seals it.

```sh
app="$work/dist/mac-arm64/MI Code (Beta).app"
codesign --force --sign - "$app/Contents/Frameworks/Electron Framework.framework"
codesign --force --sign - "$app"
node -e 'require("./scripts/prepare-server-compile-cache.cjs")({
  appOutDir:process.argv[1],electronPlatformName:"darwin",arch:3,
  packager:{appInfo:{productFilename:"MI Code (Beta)"}}
})' "$work/dist/mac-arm64"
```

Save the following as `$work/package.cjs`. Electron Builder skips signing for `--prepackaged`, so sign explicitly before it creates the DMG, ZIP and update metadata.

```js
const { createRequire } = require("node:module");
const { join } = require("node:path");
const fs = require("node:fs");
const repo = process.cwd();
const { MacPackager, build, Platform, Arch } = createRequire(
  join(repo, "apps/desktop/package.json"),
)("electron-builder");
const projectDir = join(__dirname, "project");
const prepackaged = join(__dirname, "dist/mac-arm64/MI Code (Beta).app");
const file = join(projectDir, "package.json");
const manifest = JSON.parse(fs.readFileSync(file));
const config = manifest.build;
config.afterPack = join(repo, "scripts/macos-after-pack.ts");
config.forceCodeSigning = true;
delete config.mac.identity;
delete config.mac.notarize;
config.mac.sign = join(repo, "scripts/sign-macos.ts");
config.mac.extraResources[0].from = join(repo, "assets/prod/Assets.car");
config.directories.output = join(__dirname, "release");
fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
class SignPrepackaged extends MacPackager {
  async pack(outDir, arch, targets, manager) {
    if (!(await this.sign(prepackaged, this.platformSpecificBuildOptions, arch))) {
      throw new Error("No Mac signing identity");
    }
    await super.pack(outDir, arch, targets, manager);
  }
}
build({
  projectDir,
  prepackaged,
  platformPackagerFactory: (info) => new SignPrepackaged(info),
  targets: Platform.MAC.createTarget(["dmg", "zip"], Arch.arm64),
  publish: "never",
}).then(console.log);
```

Run `CSC_NAME='MI Code Update Signing' node "$work/package.cjs"`. This uses the existing MI Code update certificate. It does not notarize the app with Apple.

Run `hdiutil verify` on the DMG. Mount it and extract the ZIP separately. For each app run `codesign --verify --deep --strict -R="$req" "$app"` using the installed version's designated requirement from `codesign -d -r-`. Smoke-test the signed executable with [the launch check](../../scripts/smoke-desktop-app.ts), a temporary home, a separate user data directory and `--use-mock-keychain`. Verify that both update feeds point to the final filenames, sizes and SHA-512 values. Collect the DMG, ZIP, their blockmaps and `latest-mac.yml` from `$work/release`. Only upload the checked artifacts once publication is authorized.

## iPhone Release with SweetPad

Use the private release workspace above. The image has SweetPad CLI 0.1.39, its matching Swift 6.4.2 and an imported Xcode 27.3 SDK. The Expo JSI build uses the separate Swift 6.4.4 installation and `/opt/sdk`. The wrappers in `/usr/local/bin/xcodebuild` and `/opt/iostools/bin/swift` select that pair.

In a fresh checkout with the frozen install complete, run these steps in order. Prebuild replaces the generated iOS project. Check `prebuild=0` and `pod=0` before continuing. Their full logs are in `/tmp/ios-prebuild.log` and `/tmp/ios-pod.log`.

```sh
cd /workspace
/opt/build/expo-scan-linux.sh
/opt/build/ios-prebuild.sh
/opt/build/ios-pod.sh
/opt/build/ios-sweetpad.sh
```

The first script enables Expo's Apple module scan on Linux, selects bsdtar and installs Expo's Linux macro executable. The last script removes Expo's literal `explicitFileType = undefined` from generated Swift references. Otherwise Swift Build can silently leave the sharing extension without an executable and skip the widget layouts. It builds the `MICode` workspace scheme in Release with Linux Hermes and signing disabled.

SweetPad cannot compile the Icon Composer icon. The script merges the Apple-compiled icon metadata, app and widget catalogs and launch storyboard from `/opt/prebuilt-assets` into the unsigned app. If the artwork, catalogs or storyboard change, regenerate those resources with Xcode on the Mac and replace them in the private image before building.

Collect `/workspace/build-sp/Build/Products/Release-iphoneos/MICode.app` with `rsync -rlptc`. Check the app and both `PlugIns/*.appex` executables, bundle identifiers, versions and extension points before signing on the Mac. The widget must include `AgentActivity` in its executable and `ExpoWidgets.bundle/ExpoWidgetsLayoutRegistry.json`. A launch on a simulator using a relabeled ad hoc copy checks startup only. Device signing, Keychain access, sharing and widget behavior need a provisioned device.
