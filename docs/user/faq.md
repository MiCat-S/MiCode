# FAQ

## What do I pay for?

MI Code is free. Use your existing Claude Code subscription or another [provider account](./install.md#providers).

## Can I add a bunch of accounts for one provider?

MI Code intentionally does not include an automatic multi-account switcher, to avoid risking provider TOS bans.

A separate work account is fine. Setup for two: [Codex](./providers-codex.md#use-multiple-accounts) · [Claude](./providers-claude.md#multiple-accounts-and-presets). For a bigger pool, manage them outside MI Code with a self-hosted proxy like [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI); it can get accounts banned. The author of upstream T3 Code walks through such a setup in [this video](https://www.youtube.com/watch?v=D8PikZ1KhUo) and [this guide](https://gist.github.com/t3dotgg/59a521d2ee8d70aaf90e280c175072af). After you set up a hub, MI Code can show its pooled limits under Usage. [Connect a hub](./usage.md#connect-a-cliproxyapi-hub)

## Can I use local models or an API key?

See [Claude routers](./providers-claude.md#openrouter-and-local-routers) and [text generation](./text-generation.md) for titles and summaries. Chat requires a configured agent.

## Where does my code go?

Your host runs the agent, which sends context directly to its provider. Your other devices connect to the host over your LAN, VPN or SSH; see [Remote access](./remote-access.md). Product usage data is **Off** by default; see [telemetry](./telemetry.md).

## Why is my provider missing?

Check the CLI and sign-in on the host. Set its [Command](./install.md#providers) if the server uses a different `PATH`. For connection failures see [Remote access](./remote-access.md).

## Open source licenses

Open **Settings → About → Legal → Open source licenses → View licenses** or **Settings → About → Open source licenses** on mobile. MI Code is an unofficial fork of T3 Code. The [MIT license](https://github.com/MiCat-S/MiCode/blob/main/LICENSE) covers source code. The [T3 Code trademark guidelines](https://github.com/pingdotgg/t3code/blob/main/TRADEMARK.md) cover the T3 Code name and logos.
