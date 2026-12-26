# FAQ

## Is MI Code a harness?

No. A harness turns an LLM into an agent (tools, execution loop, and results)—like Claude Code's Agent SDK or Codex App Server. MI Code drives those harnesses through one fast interface; it does not work without at least one installed agent.

Bring your own: Claude Code, Codex, Grok Build, OpenCode, Google Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot, or any [ACP agent](./providers-acp.md). See [Provider setup](./install.md#providers). (Longer read: [What is a harness?](https://t3.gg/blog/post/what-is-a-harness))

## Why use MI Code instead of Claude Code or the Codex app?

- **Bring your own subscription**: Use Claude, Codex, and every other agent you already have installed in one place.
- **Remote-first**: Run `t3 up` on any box and drive it from anywhere.
- **Native mobile app**: Approve steps, review PRs, and steer threads from iOS and Android.
- **Open source (MIT)**: Fork the source code under your own branding if you ever want something different.

## Can I use MI Code with my Claude Code subscription?

Yes.

## How much does MI Code cost?

Nothing. You pay your own model/agent providers.

## Can I fork or redistribute MI Code?

You can fork the source under the MIT License. MI Code is an unofficial fork of T3 Code. The upstream trademark guidelines cover the use of the T3 Code name and logos. [MI Code license](https://github.com/MiCat-S/MiCode/blob/main/LICENSE) · [T3 Code trademark guidelines](https://github.com/pingdotgg/t3code/blob/main/TRADEMARK.md)

## Why is my Claude 5-hour limit draining so fast?

Since v0.1.7, Claude in MI Code drains your 5-hour limit at the same rate as Claude Code directly (an earlier Anthropic Agent SDK discrepancy has been resolved). If you still see it, [update MI Code](./updating.md) on the machine running your agents.

## How do I use MI Code remotely?

Your agents run wherever the MI Code server runs (desktop, server, or VPS). Run `t3 up --lan` on that machine to pair over your LAN or Tailscale, or connect from the desktop app over SSH. See [Remote access](./remote-access.md).

## How do I use MI Code on my phone?

Install the MI Code app for iOS or Android and use a pairing link to connect to your computer. Keep the computer awake while it runs your agents. [Mobile installation](./install.md#mobile-app) · [Remote access](./remote-access.md)

## Will I get banned for using my subscription?

MI Code can't promise that. It drives each provider's own CLI or SDK, and each provider sets its own terms. Turning on **Read provider usage** lets MI Code read your plan's usage limits. Check your provider's terms if you're unsure.

## Can I add a bunch of accounts for one provider?

MI Code intentionally does not include an automatic multi-account switcher to avoid risking provider TOS bans. Adding a separate work/personal account is supported ([Codex](./providers-codex.md#use-multiple-accounts), [Claude](./providers-claude.md#multiple-accounts-and-presets)). For larger pools managed externally (e.g. via [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)), MI Code can display pooled limits under Usage ([Connect a hub](./usage.md#connect-a-cliproxyapi-hub)).

## Can I use an API key or OpenRouter instead of a subscription?

Yes. Add another provider instance in **Settings → Providers** with its own environment variables and endpoint (your subscription setup stays untouched). See [OpenRouter for Claude](./providers-claude.md#openrouter-and-local-routers) and [Providers](./install.md#providers).

## Does MI Code support local models?

No. MI Code focuses on frontier coding agents.

## Does my code go to T3 servers?

Your host sends code and prompts directly to your chosen provider. MI Code clients connect to your server over your LAN, VPN, or SSH.

Product usage reporting is **Off** by default. Choose **Off**, **Minimal**, or **Full** in **Settings → General → Privacy & telemetry** on web or desktop. The host uses the level you choose even when you connect from a phone. If you turn it on, the host sends usage events to the upstream T3 team. These events exclude prompts and file contents. You can include conversation text in a separate feedback report you preview and approve. See [Product usage data](./telemetry.md).

## Worktrees are eating my disk. How do I clean them up?

Enable automatic cleanup in **Settings → Worktrees → Cleanup**, or run **Delete now** in **Settings → Maintenance → Cleanup**. See [Storage cleanup](./project-settings.md#storage-cleanup).

## Is there voice input?

Yes—on-device speech on iOS, Android, and macOS 26+ desktop, or via a paired environment on web/desktop/mobile. See [Voice input](./voice-input.md).

## Does it work on Windows, Mac, and Linux?

Yes, all three (desktop app and CLI). Note: there is no standalone `t3` binary for Intel Macs (use the desktop app there), and Windows users can also run agents inside WSL. See [Install](./install.md).

## Why is my provider not showing up?

Usually the provider CLI is not installed, not signed in, or not on the `PATH` of the **server machine** (especially with version managers). Authenticate on the server machine first (e.g. `codex login` or `claude auth login`) and set **Command** in **Settings → Providers** if needed.
