# Product usage data and diagnostics

MI Code sends no product usage data unless you turn it on. When you do, prompts, responses, file contents, and credentials are never included (unless you explicitly approve an [agent feedback](#agent-feedback) card with conversation text attached).

## Product usage events

When enabled, the server sends usage events to T3 Code's endpoint at `ingest.t3.codes` under a hashed random install ID (plus random client device IDs). Events contain provider, catalog model name (non-catalog models report as custom), reasoning effort, permission mode, turn/request outcome, duration, release channel, and token counts.

## Turn telemetry on or off

- **Server / CLI**: Set `T3CODE_TELEMETRY_ENABLED=true` before starting to opt in. `DO_NOT_TRACK=1` keeps telemetry off even when you opt in.
- **Desktop app**: Export the same variables in your shell profile (macOS/Linux) or user environment variables (Windows) and restart.
- **Managed policy**: Administrators can set `"telemetry": false` in [managed policy](./managed-policy.md#other-capabilities) for servers and desktop apps.

## Mobile app

The mobile app sends no crash reports or connection traces. Mobile builds from this repository also turn Expo over-the-air updates off. Install a new build to update: when it starts, the app asks MI Code's GitHub releases page whether one is out, which you can turn off under **Settings → About → Check for updates automatically**. To get over-the-air updates as well, opt in at build time with `T3CODE_MOBILE_UPDATES_ENABLED=1` and your own `T3CODE_EAS_PROJECT_ID`.

## Desktop app updates

Desktop builds from this repository check [MI Code Releases](https://github.com/MiCat-S/MiCode/releases) for updates by default. Turn off **Check for updates automatically** in **Settings → About** to stop the checks (you can still check by hand there), or set `T3CODE_DISABLE_AUTO_UPDATE=true` in the app's launch environment to turn the updater off entirely.

## Agent feedback

Agents can report a bug or missing capability to the T3 team, who maintain the upstream app. Choose how reports are sent in **Settings → Maintenance → Agent feedback**.

- **Off** (default) disables feedback tools and `t3 feedback`.
- **When I ask** shows you a report when you ask for one. Nothing is sent until you approve it.
- **Automatic** also lets agents report MI Code problems on their own. These reports can include the problem kind, tool or command name, error code, provider, and model. They exclude report and conversation text. This mode enables `t3 feedback` CLI reporting (up to 10 reports per hour).

Approval cards show exact payloads (expected/actual/workaround, turn outline with no text, and optional **Include the conversation** up to 16 KB). File paths, usernames, hostnames, git remotes, and secret-like strings are scrubbed before saving, and reports use one-off random IDs. Reports leave your machine only when product usage events are turned on; otherwise they stay local. Inspect local reports with `t3 feedback list [--json]`.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `T3CODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
