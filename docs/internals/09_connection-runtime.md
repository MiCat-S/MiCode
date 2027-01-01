# Connection runtime

- Only the [supervisor](../../packages/client-runtime/src/connection/supervisor.ts) retries transport.
  Connect a better route before replacing a live one. Probe first on network changes.
  After suspension a socket can die silently, so a slow probe may race a replacement.
- Returning from suspension or changing network paths can try once while the OS still reports
  offline. Mobile clients share a second network read when the first foreground result is offline.
- Web, desktop, and iOS try the last working route first when a better direct route can take over
  later. Both Android clients keep the saved order, including after a restart. Route checks and
  failed switches belong to the network that started them.
- Desktop receives resume and unlock from Electron, because the window can stay visible across
  sleep. While the main window is open it samples usable IPv4 addresses, since a proxy TUN can
  keep the browser online across Wi-Fi changes.
- Phone timers can stop at backgrounding. Send urgent updates on AppState changes.
  Suspend retries unless [background work](../../packages/client-runtime/src/connection/backgroundUse.ts)
  still needs the host.
- Keep connection health separate from subscription freshness. HTTP renewal failures and
  in-flight uploads are independent of sockets. Restore subscriptions on reconnect.
  Never replay mutations automatically.
- Disconnect preserves drafts, credentials and caches. Explicit removal clears them.
  MI Code pairs directly and does not add environments or routes from a T3 Connect account.
- Exclude connecting or retrying `alwaysOn: false` machines from fleet waits when another host
  can connect. Keep explicit opens and blocked connections visible.
  Missing means always on for waits. Automatic downloads require explicit true.

## Replay and retention

Shell snapshots omit threads. Archive also emits `thread.removed`. Verify deletion before
destroying data or worktrees. Send ancestors before children or replace the chain with a snapshot.

Commit applied state, sequence and `eventLogId` together. Restores reuse sequence numbers.
Prevent cancelled or older scopes from overwriting newer data.

A subscription keeps a provider alive. [Background reads](../../packages/client-runtime/src/state/environmentThreads.ts)
use bounded HTTP. Skip active readers, wait for pending saves and check freshness at write time.
Preserve loaded history when refreshing the latest page.
