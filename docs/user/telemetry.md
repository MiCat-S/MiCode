# Privacy and telemetry

In **Settings → General → Privacy & telemetry** on web or desktop choose a level. The level starts at **Off**. If you turn it on, your computer sends usage events to the upstream T3 team at `ingest.t3.codes`. Usage events exclude prompts, replies, file contents and repository names. The upstream [privacy policy](https://t3.codes/privacy-policy) describes collection and retention.

- **Off** (default) sends no usage events, automatic error reports or agent feedback. Queued events are dropped. In-flight requests can finish. Provider requests, update checks, local logs and your own exports have separate controls.
- **Minimal** sends individual events with hashed IDs, device and app details, provider, catalog model, permissions, tool names, outcomes, timings and token counts. Vendor lists can include early-access models. Custom names become labels.
- **Full** adds filtered custom model names, sign-in type, enabled providers, changed setting names, tool counts, performance and automatic error reports. **Assume a custom name can identify your company or deployment.**

No level sends the name of a WSL distribution or a T3 Connect account ID. The mobile app has no level of its own: each computer your phone connects to uses its own setting. If MI Code and T3 Code use the same settings file, a level saved in either app applies to both.

## Check other devices

Settings lists computers that differ from this device. Changes apply to connected, writable, unlocked hosts. Check which hosts accepted the change. Applying Full can immediately raise connected hosts on Minimal. Raising a host from Off needs confirmation. Reconnecting can lower a host's level if your choice is newer, never raise it.

Check offline or read-only hosts directly. Hosts that predate the three levels ignore your saved choice. To opt out, set `T3CODE_TELEMETRY_ENABLED=false` on those hosts.

## Environment variables and managed policies

Set `T3CODE_TELEMETRY_ENABLED=false` before starting a server. For a service put it in [`service.env`](./background-service.md#configure-the-service-environment) and run `t3 service restart`. For desktop set it in your login shell or PowerShell profile and restart. For WSL set it in Windows user environment variables. Check that Settings shows a locked level.

Precedence, highest first:

1. [Managed policy](./managed-policy.md#other-capabilities) disabling telemetry
2. `DO_NOT_TRACK=1`
3. `T3CODE_TELEMETRY_ENABLED=false`
4. `T3CODE_TELEMETRY_TIER` (`off`, `minimal` or `full`, invalid values mean Off)
5. `T3CODE_TELEMETRY_ENABLED=true` (can override saved Off)
6. CI detection (Off), then saved choice

## Mobile diagnostics and update checks

MI Code mobile builds have no relay, so they send no crash reports or connection traces. The mobile app checks [MI Code Releases](https://github.com/MiCat-S/MiCode/releases) at startup; turn off **Check for updates automatically** in **Settings → About** to stop this. Expo over-the-air updates are off by default. To opt in when building your own client, set `T3CODE_MOBILE_UPDATES_ENABLED=1` and your own `T3CODE_EAS_PROJECT_ID`. For the desktop app see [Updating MI Code](./updating.md).

## Your data

Hashed IDs link installations and devices over time. Turning telemetry off leaves previous data in place. Current usage events go to `ingest.t3.codes/v2/events` and can reach PostHog. Older builds also stored IP and location details. Usage events expire after five years plus cleanup time. Device links have no fixed expiry.

Email the upstream T3 team at [privacy@t3.tools](mailto:privacy@t3.tools) to ask for a copy of your data or to delete it. Include the contents of the `anonymous-id` file from each computer that sent events. Agent feedback reports do not carry it, so the team may not be able to find those reports.

## Agent feedback

Your agent can report a bug or missing capability to the upstream T3 team. In **Settings → Maintenance → Agent feedback**, choose **Off** (default), **When I ask** or **Automatic**. Review redactions before approving. **Include the conversation** adds up to 16 KB of text. Automatic reports omit conversation and free-form text but can include tool names, error codes, provider and model. Reports stay local when telemetry is Off. Inspect them with `t3 feedback list`.

## Export diagnostics to your own OpenTelemetry receiver

This sends traces, metrics, and logs to a receiver that you run. It is separate from MI Code telemetry, and Off does not stop it.

Open **Settings → Maintenance → Diagnostics** (per environment), enter OTLP HTTP endpoints (for example `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to check the connection.

`T3CODE_OTLP_*_URL` and the standard `OTEL_EXPORTER_OTLP_*` variables override saved settings. For auth and protobuf, use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents.

Saved endpoints are sent without headers. For a receiver that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
