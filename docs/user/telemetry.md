# Product usage data and diagnostics

MI Code defaults to **Off**. If you turn on telemetry, your computer sends usage events to the upstream T3 team at `ingest.t3.codes`. Usage events exclude prompts, responses, and file contents. You can include conversation text in a separate [agent feedback](#agent-feedback) report that you preview and approve.

Choose a level in **Settings → General → Privacy & telemetry** on web or desktop. If MI Code and T3 Code use the same settings file, an explicit level saved in either app applies to both. The mobile app has no telemetry level. Each computer your phone connects to uses its own setting.

## Levels

- [**Off**](#turning-telemetry-off) stops usage events, automatic error reports, and feedback delivery. MI Code sends no event when you turn telemetry off.
- **Minimal** sends [individual usage events](#what-minimal-sends) with hashed IDs.
- **Full** adds [custom model names and diagnostics](#what-full-adds), including crash and performance reports. A model name [can reveal a private deployment](#what-full-can-reveal).

### What Minimal sends

- **App and host:** app version, release channel, operating system, CPU architecture, server mode, and client type.
- **Clients:** surface (web, desktop, mobile, or CLI), browser name, device type and model, how the client connects, and the number of threads and projects.
- **Turns:** provider, catalog model name, reasoning effort, service tier, permission and interaction mode, how the turn started (for example scheduled or by a subagent), outcome, duration, and token counts.
- **Tools and features:** names of MI Code tools that agents call, their outcome and error code, delegated task results, some feature names, and the outcome of ChatGPT sign-in and account transfer.
- **Links:** hashed IDs that link an install to its devices. See [Identifiers](#identifiers).

Each event has its own ID and timestamp. Minimal omits custom model names. No level sends repository names, the name or family of a WSL distribution, or a T3 Connect account ID. A model name is sent when MI Code's bundled catalog has it, or when the provider's own list has it and you sign in to the vendor directly: a personal Google account or Gemini API key for Antigravity, a ChatGPT or OpenAI API key account for Codex, a Claude subscription or Anthropic API key for Claude. A direct sign-in can list early-access models, and their names are then sent. Any other model appears as `custom:<driver>`, for example `custom:codex`. This covers a custom endpoint or gateway, a cloud deployment such as Bedrock, Gemini Enterprise or Agent Platform, and a sign-in that MI Code cannot identify. Grok Build, Kiro and Muse Code have no bundled catalog, so they use the provider's own list in the same way. Mobile crash reporting is separate from the error reports that Full adds.

### What Full adds

- Custom model names, after filtering.
- Provider sign-in type (such as a Claude plan, an API key or a custom endpoint), the number of provider instances, and the provider drivers you enabled.
- Names of settings you changed from their default, never their values. This includes the Labs features you turned on.
- How many tool calls of each kind a turn made: commands, file changes, file searches, web searches, subagents, and other tools. Never a command or a file path.
- How many times a turn used each tool from a fixed list: the built-in tools of a provider, such as Read and Grep, and MI Code's own tools. Every other tool is counted together as "other". Full never sends the name of an MCP server or of a custom tool.
- The version of the provider CLI, when it is a plain version number.
- Time to first output, how long the database took to open at startup, and event-loop stall signals with memory use.
- A summary of slow operations, at most once every 6 hours: how many app requests and Git operations ran, their typical and slowest times, the 10 slowest of each by name, and the size of the database file. Live updates that stay open are not counted. The names are the names of the operations in MI Code's code. The summary has no arguments, paths, branch names or SQL.
- A count each time a provider process stops by itself during a turn, with the provider name.
- A count when the desktop window's process dies or the server did not stop cleanly, with a reason from a fixed list. MI Code sends at most one of these an hour for each.
- The result of a server update: committed, rolled back or failed, with the two version numbers.
- Automatic error reports: the error class or failure code, up to 8 MI Code source file names with line numbers, a fingerprint, and a repeat count. Reports about a provider run add the provider and model. Reports never include the error message or the full stack.

## Identifiers

Usage events use pseudonymous IDs.

- **Install ID.** When telemetry is enabled, each server or desktop install creates a random ID in the `anonymous-id` file in its state directory (`~/.t3/userdata/anonymous-id` by default). Events carry a SHA-256 hash of it. Anyone with the raw ID and the stored events can match them.
- **Device ID.** Web and desktop send a hash of a random device ID to the host only when telemetry is on. The mobile app sends the device hash to the host when connecting. The host forwards it only at Minimal or Full, in a separate event that links the device and the installation. The upstream service replaces the hash with a keyed hash before storing or forwarding it.

These IDs let the upstream team count installations and link usage events from one install over time. MI Code does not read T3 Connect account IDs for telemetry or use your Claude, OpenAI, or other provider account to identify you.

## What Full can reveal

A custom model name can reveal a private deployment, an internal proxy, or a company name. MI Code filters out URLs, spaces, unusual characters and common token and email patterns. When it recognizes a local model path, it keeps only the file name. Filtering cannot catch every sensitive value. Treat the name as sent.

If this is sensitive, leave telemetry Off or choose Minimal.

## How your choice applies

Your choice is saved on this device. MI Code also writes it to each connected host that you can change and that is not locked. Settings lists a host when its level differs from this device.

- **Lowering** applies at once to those hosts. Later, a device with the lower choice also lowers a host when it connects, unless the host has a newer choice. This uses the time of each choice, so device clocks can change the result. A tie goes to the more private level.
- **Choosing Full** applies immediately to this device and to your connected computers that are below Full. If one of them is Off, MI Code asks first, and only the computers you select change. A host that connects later keeps its level. To include it, apply Full again.
- **Raising to Minimal** asks first, and applies only to the hosts you select. Hosts you did not select keep their level. Lowering this device never raises a host that is lower, unless you select it.
- **Not changed:** read-only connections, offline hosts, hosts locked by an [environment variable or managed policy](#environment-variables-and-managed-policies), and hosts too old for the three levels. When MI Code asks you to confirm a change, it lists each with the reason. Change a read-only host on the host itself. Old hosts ignore the saved choice, so turn them off with an environment variable. A host that keeps its level also keeps what this device told it when it connected (its hashed ID, app version and operating system, and at Full the names of its Labs toggles) until this device connects again.
- **Paused hosts:** a desktop app sends nothing until your login shell answers (see [below](#environment-variables-and-managed-policies)). Settings shows it as paused with its saved choice. Full does not raise it, and a raise to Minimal does not select it by default.
- **Failed saves:** a host that does not accept the change is listed as not changed. If this device cannot save a lower level, it uses the lower level until you reload or restart the app, and you can apply the level again to retry. If it cannot save a higher level, no host is raised.
- **Unreadable settings:** if a saved choice exists but cannot be read when MI Code starts, MI Code uses Off until it can. A server that is running keeps the last level it read.

## Turning telemetry off

MI Code saves Off on this device and sends the setting to [connected computers you can change](#how-your-choice-applies). Each device or host that applies Off stops sending telemetry, drops queued events and cancels retries. Turning telemetry back on does not send the discarded events.

Requests already in progress can finish. Off does not [delete data already sent](#your-data). It leaves local logs, [your own OpenTelemetry export](#export-diagnostics-to-your-own-opentelemetry-receiver), provider requests, and [update checks](./updating.md) unchanged.

## Environment variables and managed policies

These take precedence over the saved setting and lock it. In the desktop app and in a browser opened from that server, Settings then shows the locked level, cannot change it, and names what locks it. That device also sends nothing above the locked level to other computers it connects to. The lock stays on that computer: it is not saved as your choice and does not change other computers.

- **Server / CLI:** set `T3CODE_TELEMETRY_TIER=off|minimal|full`, `T3CODE_TELEMETRY_ENABLED=false`, or `DO_NOT_TRACK=1` before starting. Precedence: managed policy, then `DO_NOT_TRACK`, then `T3CODE_TELEMETRY_ENABLED=false`, then `T3CODE_TELEMETRY_TIER`, then `T3CODE_TELEMETRY_ENABLED=true`, then CI detection, then the saved setting. An unknown `T3CODE_TELEMETRY_TIER` value means Off. `T3CODE_TELEMETRY_ENABLED=true` turns a saved Off into Minimal. CI environments (`CI`, `GITHUB_ACTIONS`, `GITLAB_CI`, `JENKINS_URL`, and others) default to Off unless you explicitly enable telemetry with one of these variables.
- **Desktop app:** set the variables in your login shell profile (macOS and Linux) or PowerShell profile (Windows), then restart the app. The app sends no telemetry until it reads them from your own login shell: `SHELL`, or your account's login shell when `SHELL` is not set. Another shell can supply `PATH`, but it does not end the wait. If your shell fails or never answers, telemetry stays paused. Check that Settings shows the level as locked. With the WSL backend on Windows, the app passes the variables to WSL once, when it starts the backend, and does not wait for your PowerShell profile. Set them as Windows user environment variables instead.
- **Managed policy:** administrators can set `"telemetry": false` in [managed policy](./managed-policy.md#other-capabilities) for servers and desktop apps.

Builds from before the three levels ignore the saved setting. Use `T3CODE_TELEMETRY_ENABLED=false` for those.

## Mobile diagnostics and app updates

MI Code mobile builds do not send crash reports or connection traces through a relay. You can copy a local report from **Settings → About → Diagnostics → Copy crash report**. It can include raw error messages, so read it before sharing.

The mobile app checks [MI Code Releases](https://github.com/MiCat-S/MiCode/releases) at startup. Turn off **Check for updates automatically** in **Settings → About** to stop this check. Expo over-the-air updates are off by default. To opt in when building your own client, set `T3CODE_MOBILE_UPDATES_ENABLED=1` and use your own `T3CODE_EAS_PROJECT_ID`.

## Desktop app updates

The desktop app checks [MI Code Releases](https://github.com/MiCat-S/MiCode/releases) by default. Turn off **Check for updates automatically** in **Settings → About** to keep only manual checks. Set `T3CODE_DISABLE_AUTO_UPDATE=true` in the app's launch environment to disable the updater entirely.

## Where data goes and how long it stays

The upstream T3 team runs this service. These are the retention periods it describes for usage data.

- **Current builds** use `ingest.t3.codes/v2/events`. The service keeps only the fields allowed at each level. Its network provider and the service see your IP address to deliver requests and limit abuse. The service does not store IP address, location, network, or user agent with these events.
- **Older builds** used an earlier endpoint that also recorded IP address, city, region, country, timezone, network owner, and user agent. IP address, city, and user agent are set to expire after about 30 days. The other fields stay with the event.
- **Usage events** are set to expire after five years. Removal runs in the background and archive copies are cleaned separately, so removal can take longer. Links between installations and devices have no fixed expiry.
- **PostHog** may still hold events from earlier builds. The upstream service can also forward events to PostHog.

## Your data

Email the upstream T3 team at [privacy@t3.tools](mailto:privacy@t3.tools) to request a copy or deletion of your usage data. Include the contents of the `anonymous-id` file from each computer that sent events. Feedback reports do not carry that identifier, so the team may be unable to locate them.

## Agent feedback

Your agent can report a bug or missing capability to the upstream T3 team. Choose how reports are sent in **Settings → Maintenance → Agent feedback**.

- **Off** (default) disables feedback tools and `t3 feedback`.
- **When I ask** shows you a report when you ask for one. Nothing is sent until you approve it.
- **Automatic** also lets agents report MI Code problems on their own. These reports can include the problem kind, tool or command name, error code, provider, and model. They exclude report and conversation text. This mode enables `t3 feedback` CLI reporting (up to 10 reports per hour).

A report you approve contains what the agent expected, what happened, and any workaround (up to 300 characters each), plus an outline of recent turns without their text. If you select **Include the conversation**, it also contains up to 16 KB of conversation text. A report sent without a card contains only the problem kind, the tool or command name, the error code when known, and the provider and model.

Before saving a report, MI Code tries to remove your home folder, username, hostname, workspace paths, branch, project title, Git remotes, and secret-like strings. This is best effort, so read the preview. Reports are sent without your install ID or host details.

MI Code keeps a copy of each report on your machine. See them with `t3 feedback list [--json]`. Reports leave your machine only while telemetry is Minimal or Full. When it is Off, the card says the report was not sent.

## Export diagnostics to your own OpenTelemetry receiver

This sends traces, metrics, and logs to a receiver that you run. It is separate from MI Code telemetry, and Off does not stop it.

Open **Settings → Maintenance → Diagnostics** (per environment), enter OTLP HTTP endpoints (for example `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to check the connection.

`T3CODE_OTLP_*_URL` and the standard `OTEL_EXPORTER_OTLP_*` variables override saved settings. For auth and protobuf, use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents.

Saved endpoints are sent without headers. For a receiver that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
