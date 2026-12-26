<p align="center">
  <img src="./assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="MI Code" />
</p>

<h1 align="center">MI Code</h1>

<p align="center"><a href="./README.md">中文</a> · <strong>English</strong></p>

MI Code is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code), maintained independently by one person. T3 Tools, Inc. does not endorse or maintain it. MI Code runs coding agents on your machine and lets you work with them from desktop, web, and mobile, using the subscriptions and setup you already have for Claude Code, Codex, Cursor, and other tools.

MI Code merges upstream T3 Code regularly. It differs from upstream in the ways below.

## How MI Code differs from T3 Code

- **No T3 Connect.** The T3 account sign-in, cloud relay, and their entry points are gone from desktop, web, iOS, and the CLI. Phones and other devices connect to your computer directly over a local network, a VPN, or SSH; see [Remote access](./docs/user/remote-access.md). Features that depend on the relay are off as well: device discovery, guest links, and remote activity push. A device that only ever connected through the cloud relay has to pair again with the computer's direct address.
- **Codex keeps its own identity.** Upstream renames the Codex client to T3 Code. MI Code does not: sessions and model probes identify as `codex-tui` with the installed Codex version, the same as running `codex` in a terminal, and a prompt you type is marked as yours the way the terminal marks it; background jobs such as title generation use `codex exec`'s own `codex_exec`.
- **Adjustable idle session timeout.** Upstream ends a resumable agent process 2 minutes after a turn finishes (up to 8 minutes for a Codex thread you are viewing, 30 minutes for Pi and Antigravity). MI Code keeps it for 30 minutes by default; change it in **Settings → Maintenance → Background activity → Idle session timeout**. A duration you set ends the process on time, whether or not the thread is open.
- **nxbridge collaboration switch.** With [nxbridge](https://github.com/nxbridge/nxbridge) installed, turn on **Settings → Chat → Subagents and side chats → nxbridge collaboration**. Claude and Codex then hand work meant for each other to their background nxbridge partner instead of a delegated child thread, and start a subagent only when you ask for one. The same switch makes charts appear only when you ask and lets agents check their own UI edits in the preview. It is off by default, and other providers keep the usual instructions.
- **Updates come from this repository.** The desktop app checks this repository's [GitHub Releases](https://github.com/MiCat-S/MiCode/releases) by default. Turn automatic checks off in **Settings → About**; manual checks still work. The phone app looks for a new package when it starts and shows a notice on the home screen that opens the release page; the same setting turns it off. macOS packages are signed with a fixed self-signed certificate and are not notarized by Apple. Release tags look like `v0.1.14+micode.1`.
- **Prompt enhancement.** A button next to the composer's model picker rewrites your draft into a clearer, more direct prompt and replaces the text in place; undo brings the original back. In an existing thread it also reads the recent turns for context. Change the instructions or the model in **Settings → Threads → Prompt enhancement**; see [Enhance a prompt](./docs/user/composer.md#enhance-a-prompt).
- **Astra writes titles and other generated text.** Upstream defaults to GPT-6 Luna at low reasoning. MI Code uses GPT-6.3 Astra at medium, for both generated text and prompt enhancement; change either in **Settings → Threads**. See [Text generation models](./docs/user/text-generation.md).
- **Subagents share one card.** Upstream lists each subagent as its own line and hides the rest behind "Show more". MI Code puts subagents started together in one compact card that counts how many are running, done, or failed and opens to the full list. The card stays until all of them finish.
- **No usage data by default.** The telemetry level starts at Off, so no usage events, automatic error reports or connection diagnostics are sent; choose Minimal or Full in **Settings → General → Privacy & telemetry** to opt in. The mobile diagnostic switches and Expo over-the-air updates are off by default too. Agent feedback, which sends reports to the T3 team, is off as well; upstream defaults to "When I ask". See [Diagnostics and update settings](./docs/user/telemetry.md).
- **Takes over the `t3` command.** When you install the command from Settings, MI Code replaces a `t3` launcher written by T3 Code. A file with that name from anything else is left alone.
- **Separate app ID.** The desktop app ID is `io.github.micats.micode`, so MI Code installs alongside T3 Code. Both use the data in `~/.t3` by default, in the same format. To give MI Code its own data, set `T3CODE_HOME` to another directory before starting it.

## Install

- **macOS.** Download the latest DMG from [Releases](https://github.com/MiCat-S/MiCode/releases) and drag MI Code into Applications. The app is not notarized, so if macOS blocks the first launch, open **System Settings → Privacy & Security** and choose **Open Anyway**. Later versions update from inside the app.
- **iPhone.** Releases include an unsigned IPA; sign it with your own Apple certificate and provisioning profile to install it. You can also build it yourself with the [mobile build guide](./apps/mobile/README.md), which includes local build steps for an Xcode Personal Team.
- **Android.** Releases include an ARM64 APK for Android 7.0 and later. Open the downloaded file on your phone to install it, and allow your browser or file manager to install unknown apps when Android asks. Later versions install over the existing app.
- **From source.** Install the pinned dependencies with `vp i` from the repository root, run `vp run dev`, and open the link it prints. The [development guide](./docs/operations/00_development.md) covers builds and packaging for macOS, Windows, and Linux.

## Issues

Report MI Code issues on [this repository](https://github.com/MiCat-S/MiCode/issues). The [architecture guide](./docs/internals/01_architecture.md) and [documentation index](./docs/README.md) cover the code inherited from upstream.

## License

The source code is available under the [MIT License](./LICENSE), with the original copyright notice preserved. The [upstream trademark policy](./TRADEMARK.md) covers the T3 Code marks.
