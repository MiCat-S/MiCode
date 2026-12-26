import type { DesktopConnectionSignal } from "@t3tools/contracts/ipc";
import {
  isBenchmarkingAddressHost,
  isTailnetHost,
  isVirtualInterface,
} from "@t3tools/shared/hostClassification";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";

import {
  DesktopNetworkInterfaces,
  type NetworkInterfaces,
} from "../backend/DesktopNetworkInterfaces.ts";
import { ElectronPowerMonitor } from "../electron/ElectronPowerMonitor.ts";
import { ElectronWindow } from "../electron/ElectronWindow.ts";
import { CONNECTION_SIGNAL_CHANNEL } from "../ipc/channels.ts";

function interfaceAddresses(interfaces: NetworkInterfaces, platform: NodeJS.Platform): string {
  return Object.entries(interfaces)
    .flatMap(([name, entries = []]) => {
      if (isVirtualInterface(name, platform) || /^(awdl|llw)\d+$/.test(name)) return [];
      // macOS uses utun for proxies and VPNs alike. Tailscale identifies its interface by address.
      if (/^utun\d+$/.test(name) && !entries.some(({ address }) => isTailnetHost(address)))
        return [];
      return entries.flatMap(({ address, family, internal }) =>
        internal ||
        (family !== "IPv4" && family !== 4) ||
        address.startsWith("169.254.") ||
        isBenchmarkingAddressHost(address)
          ? []
          : [`${name}:${address}`],
      );
    })
    .sort()
    .join("\n");
}

export const start = Effect.fn("desktop.connectionSignals.start")(function* (
  platform: NodeJS.Platform,
) {
  const powerMonitor = yield* ElectronPowerMonitor;
  const { main } = yield* ElectronWindow;
  const network = yield* DesktopNetworkInterfaces;
  const send = (signal: DesktopConnectionSignal) =>
    main.pipe(
      Effect.map(
        Option.map((window) => window.webContents.send(CONNECTION_SIGNAL_CHANNEL, signal)),
      ),
      Effect.asVoid,
    );
  const runFork = Effect.runForkWith(yield* Effect.context<never>());
  yield* powerMonitor.onSimpleEvent("resume", () => void runFork(send("system-resumed")));
  yield* powerMonitor.onSimpleEvent("unlock-screen", () => void runFork(send("screen-unlocked")));

  // A TUN can keep Chromium online across Wi-Fi changes. Read interfaces without spawning commands.
  let previous: { window: Electron.BrowserWindow; addresses: string } | undefined;
  yield* Effect.gen(function* () {
    const window = yield* main;
    if (Option.isNone(window)) {
      previous = undefined;
      return;
    }
    const addresses = interfaceAddresses(yield* network.read, platform);
    const changed = previous?.window === window.value && previous.addresses !== addresses;
    previous = { window: window.value, addresses };
    if (changed) window.value.webContents.send(CONNECTION_SIGNAL_CHANNEL, "network-changed");
  }).pipe(Effect.repeat(Schedule.spaced("5 seconds")), Effect.forkScoped);
});
