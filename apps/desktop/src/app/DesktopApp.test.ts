import * as NodeSqlite from "node:sqlite";

import type * as Electron from "electron";
import { assert, expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as HttpClient from "effect/http/HttpClient";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as NetService from "@t3tools/shared/Net";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { vi } from "vite-plus/test";

vi.mock("electron", () => ({}));
vi.mock("../ipc/DesktopIpcHandlers.ts", () => ({
  installDesktopIpcHandlers: () => Effect.void,
}));
vi.mock("../updates/DesktopRemoteUpdates.ts", () => ({ listen: Effect.void }));
vi.mock("../backend/DesktopBackendRecoveryProcess.ts", () => ({
  make: () => ({ recover: async () => undefined }),
}));
vi.mock("./DesktopStartupRecovery.ts", () => ({ listen: Effect.void }));

import * as DesktopApp from "./DesktopApp.ts";
import * as DesktopAppActivation from "./DesktopAppActivation.ts";
import * as DesktopAppIdentity from "./DesktopAppIdentity.ts";
import * as DesktopClerk from "./DesktopClerk.ts";
import * as DesktopConnectionSignals from "./DesktopConnectionSignals.ts";
import * as DesktopCustomFrontend from "./DesktopCustomFrontend.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import * as DesktopLegacyLocalStorage from "./DesktopLegacyLocalStorage.ts";
import * as DesktopLifecycle from "./DesktopLifecycle.ts";
import * as DesktopLinuxUrlHandler from "./DesktopLinuxUrlHandler.ts";
import * as DesktopPreReadyPlatform from "./DesktopPreReadyPlatform.ts";
import * as DesktopShutdown from "./DesktopShutdown.ts";
import * as DesktopState from "./DesktopState.ts";
import * as DesktopThreadNotifications from "./DesktopThreadNotifications.ts";
import * as DesktopBackendPool from "../backend/DesktopBackendPool.ts";
import * as DesktopServerExposure from "../backend/DesktopServerExposure.ts";
import * as ElectronApp from "../electron/ElectronApp.ts";
import * as ElectronDialog from "../electron/ElectronDialog.ts";
import * as ElectronProtocol from "../electron/ElectronProtocol.ts";
import * as ElectronSafeStorage from "../electron/ElectronSafeStorage.ts";
import * as PreviewPasskeys from "../preview/Passkeys.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopShellEnvironment from "../shell/DesktopShellEnvironment.ts";
import * as DesktopSnapShot from "../snapShot/DesktopSnapShot.ts";
import * as DesktopTray from "../window/DesktopTray.ts";
import * as DesktopRendererHistory from "../telemetry/DesktopRendererHistory.ts";
import * as DesktopUpdates from "../updates/DesktopUpdates.ts";
import * as DesktopApplicationMenu from "../window/DesktopApplicationMenu.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";
import * as DesktopWslBackend from "../wsl/DesktopWslBackend.ts";

import * as BrowserImport from "../preview/BrowserImport/BrowserImport.ts";
import * as DesktopBackendConfiguration from "../backend/DesktopBackendConfiguration.ts";
import * as DesktopNetworkInterfaces from "../backend/DesktopNetworkInterfaces.ts";
import * as DesktopCliCommand from "./DesktopCliCommand.ts";
import * as DesktopCliShim from "./DesktopCliShim.ts";
import * as DesktopClientSettings from "../settings/DesktopClientSettings.ts";
import * as DesktopConnectionCatalogStore from "./DesktopConnectionCatalogStore.ts";
import * as DesktopIpc from "../ipc/DesktopIpc.ts";
import { CONNECTION_SIGNAL_CHANNEL } from "../ipc/channels.ts";
import * as DesktopLocalEnvironmentAuth from "../backend/DesktopLocalEnvironmentAuth.ts";
import * as DesktopManagedPolicy from "./DesktopManagedPolicy.ts";
import * as DesktopClockFormat from "./DesktopClockFormat.ts";
import * as DesktopPrimaryPaste from "./DesktopPrimaryPaste.ts";
import * as DesktopSshEnvironment from "../ssh/DesktopSshEnvironment.ts";
import * as DesktopSshPasswordPrompts from "../ssh/DesktopSshPasswordPrompts.ts";
import * as DesktopTelemetryPublisher from "../telemetry/DesktopTelemetryPublisher.ts";
import * as DesktopWebLinks from "./DesktopWebLinks.ts";
import * as DesktopWslEnvironment from "../wsl/DesktopWslEnvironment.ts";
import * as ElectronMenu from "../electron/ElectronMenu.ts";
import * as ElectronPowerMonitor from "../electron/ElectronPowerMonitor.ts";
import * as ElectronShell from "../electron/ElectronShell.ts";
import * as ElectronTheme from "../electron/ElectronTheme.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as MacPermissions from "../permissions/MacPermissions.ts";
import * as LoopbackTunnel from "../preview/LoopbackTunnel.ts";
import * as PreviewManager from "../preview/Manager.ts";
import * as AppleSpeech from "../speech/AppleSpeech.ts";

it.effect("wakes the desktop connection on native resume and address changes beneath a proxy", () =>
  Effect.gen(function* () {
    const interfaceInfo = (address: string) => ({ address, family: "IPv4", internal: false });
    const interfaces = yield* Ref.make<DesktopNetworkInterfaces.NetworkInterfaces>({
      en0: [interfaceInfo("192.168.1.10")],
      utun5: [interfaceInfo("198.18.0.1")],
    });
    const signals = yield* Queue.unbounded<readonly [string, string]>();
    const window = {
      webContents: {
        send: (channel: string, signal: string) => Queue.offerUnsafe(signals, [channel, signal]),
      },
    } as unknown as Electron.BrowserWindow;
    const main = yield* Ref.make<Option.Option<Electron.BrowserWindow>>(Option.some(window));
    const firstSample = yield* Deferred.make<void>();
    const callbacks = new Map<string, () => void>();
    yield* DesktopConnectionSignals.start("darwin").pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.mock(ElectronPowerMonitor.ElectronPowerMonitor, {
            onSimpleEvent: (event, callback) =>
              Effect.sync(() => {
                callbacks.set(event, callback);
              }),
          }),
          Layer.mock(ElectronWindow.ElectronWindow, { main: Ref.get(main) }),
        ),
      ),
      Effect.provideService(DesktopNetworkInterfaces.DesktopNetworkInterfaces, {
        read: Ref.get(interfaces).pipe(Effect.tap(() => Deferred.succeed(firstSample, undefined))),
      }),
    );

    callbacks.get("resume")!();
    expect(yield* Queue.take(signals)).toEqual([CONNECTION_SIGNAL_CHANNEL, "system-resumed"]);
    callbacks.get("unlock-screen")!();
    expect(yield* Queue.take(signals)).toEqual([CONNECTION_SIGNAL_CHANNEL, "screen-unlocked"]);

    yield* Deferred.await(firstSample);
    yield* Ref.update(interfaces, (current) => ({
      ...current,
      utun5: [interfaceInfo("198.19.0.1")],
      utun6: [interfaceInfo("10.8.0.2")],
      veth001: [interfaceInfo("172.16.0.1")],
      awdl0: [interfaceInfo("10.8.0.3")],
      en0: [
        interfaceInfo("192.168.1.10"),
        interfaceInfo("169.254.0.1"),
        { address: "2001:db8::1", family: "IPv6", internal: false },
      ],
    }));
    yield* TestClock.adjust("5 seconds");
    expect(yield* Queue.size(signals)).toBe(0);

    yield* Ref.update(interfaces, (current) => ({
      ...current,
      en0: [interfaceInfo("192.168.2.10")],
    }));
    yield* TestClock.adjust("5 seconds");
    expect(yield* Queue.take(signals)).toEqual([CONNECTION_SIGNAL_CHANNEL, "network-changed"]);

    yield* Ref.set(main, Option.none());
    yield* Ref.update(interfaces, (current) => ({
      ...current,
      en0: [interfaceInfo("192.168.3.10")],
    }));
    yield* TestClock.adjust("5 seconds");
    yield* Ref.set(main, Option.some(window));
    yield* TestClock.adjust("5 seconds");
    expect(yield* Queue.size(signals)).toBe(0);
  }),
);

interface StubbedDesktop {
  readonly localEnvironmentEnabled: boolean;
  readonly environment: Partial<DesktopEnvironment.DesktopEnvironment["Service"]>;
  readonly fileSystem: Layer.Layer<FileSystem.FileSystem>;
  readonly record: (event: string) => Effect.Effect<void>;
  readonly windowStarted: Deferred.Deferred<void>;
  readonly registerLinuxUrlHandler: Effect.Effect<void>;
  readonly initializeSnapShot?: Effect.Effect<void>;
  readonly backends?: ReadonlyArray<{ readonly stop: () => Effect.Effect<void> }>;
  readonly flushRendererHistory?: Effect.Effect<void>;
  readonly tokenRequested?: Deferred.Deferred<void>;
  readonly activationStarted?: Deferred.Deferred<void>;
  readonly signalsTakenOver?: Deferred.Deferred<void>;
  readonly answerDialog?: (options: Electron.MessageBoxOptions) => number;
}

const runStubbedDesktop = (stub: StubbedDesktop) =>
  Effect.gen(function* () {
    const quitting = yield* Ref.make(false);
    const runApp = DesktopApp.program
      .pipe(
        Effect.provide(NodeCrypto.layer),
        Effect.provideService(DesktopAppIdentity.DesktopAppIdentity, {
          resolveUserDataPath: Effect.succeed("/isolated/userdata"),
          configure: stub.record("identity"),
        } as DesktopAppIdentity.DesktopAppIdentity["Service"]),
        Effect.provideService(ElectronApp.ElectronApp, {
          setPath: () => Effect.void,
          whenReady: stub.record("ready"),
          quit: stub.record("quit"),
        } as unknown as ElectronApp.ElectronApp["Service"]),
        Effect.provideService(ElectronDialog.ElectronDialog, {
          showErrorBox: () => Effect.die("unexpected fatal startup error"),
          showMessageBox: (options: Electron.MessageBoxOptions) =>
            stub.answerDialog
              ? Effect.succeed({ response: stub.answerDialog(options), checkboxChecked: false })
              : Effect.die("unexpected message box"),
        } as unknown as ElectronDialog.ElectronDialog["Service"]),
        Effect.provideService(DesktopEnvironment.DesktopEnvironment, {
          platform: "linux",
          isDevelopment: false,
          isPackaged: true,
          stateDir: "/isolated/userdata",
          configuredBackendPort: Option.some(3773),
          defaultDesktopSettings: { serverExposureMode: "local-only" },
          ...stub.environment,
        } as unknown as DesktopEnvironment.DesktopEnvironment["Service"]),
        Effect.provideService(DesktopPreReadyPlatform.DesktopPreReadyElectronOptions, {
          linux: null,
          linuxPasswordStoreCommandLine: "basic",
          completeForwardedLaunch: Effect.void,
        }),
        Effect.provideService(DesktopShellEnvironment.DesktopShellEnvironment, {
          installIntoProcess: Effect.succeed(true),
          awaitDiscovery: Effect.succeed(true),
          awaitUserShellDiscovery: Effect.succeed(true),
          discoveryFinished: Effect.succeed(true),
          updates: Stream.empty,
        }),
        Effect.provide(
          DesktopAppSettings.layerTest({
            ...DesktopAppSettings.DEFAULT_DESKTOP_SETTINGS,
            localEnvironmentEnabled: stub.localEnvironmentEnabled,
          }),
        ),
        Effect.provideService(DesktopLifecycle.DesktopLifecycle, {
          register: () => Effect.void,
          relaunch: () => Effect.void,
          takeOverSignals: stub.signalsTakenOver
            ? Deferred.succeed(stub.signalsTakenOver, undefined).pipe(Effect.asVoid)
            : Effect.void,
        }),
        Effect.provideService(DesktopClerk.DesktopClerk, {
          configure: () => Effect.void,
        } as DesktopClerk.DesktopClerk["Service"]),
        Effect.provideService(ElectronSafeStorage.ElectronSafeStorage, {
          selectedStorageBackend: Effect.succeedNone,
        } as unknown as ElectronSafeStorage.ElectronSafeStorage["Service"]),
        Effect.provideService(PreviewPasskeys.PreviewPasskeys, {
          configure: Effect.void,
        } as PreviewPasskeys.PreviewPasskeys["Service"]),
        Effect.provideService(DesktopApplicationMenu.DesktopApplicationMenu, {
          applySavedLanguage: Effect.void,
          configure: stub.record("menu"),
        }),
        Effect.provideService(DesktopUpdates.DesktopUpdates, {
          configure: Effect.void,
        } as unknown as DesktopUpdates.DesktopUpdates["Service"]),
        Effect.provideService(DesktopLinuxUrlHandler.DesktopLinuxUrlHandler, {
          register: stub.registerLinuxUrlHandler,
        }),
      )
      .pipe(
        Effect.provideService(ElectronProtocol.ElectronProtocol, {
          registerDesktopProtocol: () => Effect.void,
        } as unknown as ElectronProtocol.ElectronProtocol["Service"]),
        Effect.provideService(DesktopLegacyLocalStorage.DesktopLegacyLocalStorage, {
          load: () => Effect.void,
        } as unknown as DesktopLegacyLocalStorage.DesktopLegacyLocalStorage["Service"]),
        Effect.provideService(DesktopSnapShot.DesktopSnapShot, {
          initialize: stub.initializeSnapShot ?? Effect.void,
        } as DesktopSnapShot.DesktopSnapShot["Service"]),
        Effect.provideService(DesktopTray.DesktopTray, {
          initialize: stub.record("tray"),
          configure: () => Effect.void,
        }),
        Effect.provideService(DesktopState.DesktopState, {
          quitting,
        } as DesktopState.DesktopState["Service"]),
        Effect.provideService(DesktopWindow.DesktopWindow, {
          ensureMain: stub
            .record("window")
            .pipe(Effect.andThen(Deferred.succeed(stub.windowStarted, undefined))),
          createMainIfBackendReady: stub
            .record("window")
            .pipe(Effect.andThen(Deferred.succeed(stub.windowStarted, undefined))),
        } as unknown as DesktopWindow.DesktopWindow["Service"]),
        Effect.provideService(DesktopBackendPool.DesktopBackendPool, {
          primary: Effect.succeed({
            start: stub.record("backend"),
            currentConfig: Effect.succeedSome({ preflightFailure: Option.none() }),
          }),
          list: Effect.succeed(stub.backends ?? []),
        } as unknown as DesktopBackendPool.DesktopBackendPool["Service"]),
        Effect.provideService(DesktopServerExposure.DesktopServerExposure, {
          configureFromSettings: () => Effect.succeed({ mode: "local-only" }),
          backendConfig: Effect.succeed({ httpBaseUrl: new URL("http://127.0.0.1:3773") }),
          disableRetiredTailscaleServe: stub.record("serve-retired"),
        } as unknown as DesktopServerExposure.DesktopServerExposure["Service"]),
        Effect.provideService(DesktopWslBackend.DesktopWslBackend, {
          reconcile: Effect.void,
        } as DesktopWslBackend.DesktopWslBackend["Service"]),
        Effect.provideService(DesktopAppActivation.DesktopAppActivation, {
          start: stub.activationStarted
            ? Deferred.succeed(stub.activationStarted, undefined)
            : Effect.void,
        } as unknown as DesktopAppActivation.DesktopAppActivation["Service"]),
        Effect.provideService(DesktopRendererHistory.DesktopRendererHistory, {
          shutdown: stub.flushRendererHistory ?? Effect.void,
        } as DesktopRendererHistory.DesktopRendererHistory["Service"]),
      );
    return yield* runApp.pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.mock(DesktopCustomFrontend.DesktopCustomFrontend, {
            current: () => undefined,
            start: Effect.void,
          }),
          Layer.mock(BrowserImport.BrowserImport, {}),
          Layer.mock(ChildProcessSpawner.ChildProcessSpawner, {}),
          Layer.mock(DesktopBackendConfiguration.DesktopBackendConfiguration, {}),
          Layer.mock(DesktopCliCommand.DesktopCliCommand, {}),
          Layer.mock(DesktopClientSettings.DesktopClientSettings, {}),
          Layer.mock(DesktopConnectionCatalogStore.DesktopConnectionCatalogStore, {}),
          Layer.mock(DesktopIpc.DesktopIpc, {}),
          Layer.mock(DesktopLocalEnvironmentAuth.DesktopLocalEnvironmentAuth, {
            getBearerToken: stub
              .record("token")
              .pipe(
                Effect.andThen(
                  stub.tokenRequested
                    ? Deferred.succeed(stub.tokenRequested, undefined)
                    : Effect.void,
                ),
                Effect.as("token"),
              ),
          }),
          Layer.mock(DesktopNetworkInterfaces.DesktopNetworkInterfaces, {
            read: Effect.succeed({}),
          }),
          Layer.mock(DesktopManagedPolicy.DesktopManagedPolicy, {}),
          Layer.succeed(DesktopPrimaryPaste.DesktopPrimaryPaste, { enabled: true }),
          Layer.succeed(DesktopClockFormat.DesktopClockFormat, { hourCycle: undefined }),
          Layer.mock(DesktopSshEnvironment.DesktopSshEnvironment, {}),
          Layer.mock(DesktopSshPasswordPrompts.DesktopSshPasswordPrompts, {}),
          Layer.mock(DesktopTelemetryPublisher.DesktopTelemetryPublisher, {}),
          Layer.mock(DesktopThreadNotifications.DesktopThreadNotifications, {}),
          Layer.mock(DesktopWebLinks.DesktopWebLinks, {}),
          Layer.mock(DesktopWslEnvironment.DesktopWslEnvironment, {}),
          Layer.mock(ElectronMenu.ElectronMenu, {}),
          Layer.mock(ElectronPowerMonitor.ElectronPowerMonitor, {
            onSimpleEvent: () => Effect.void,
          }),
          Layer.mock(ElectronShell.ElectronShell, {}),
          Layer.mock(ElectronTheme.ElectronTheme, {}),
          Layer.mock(ElectronWindow.ElectronWindow, { main: Effect.succeedNone }),
          Layer.mock(MacPermissions.MacPermissions, {}),
          Layer.mock(AppleSpeech.AppleSpeech, {}),
          Layer.mock(LoopbackTunnel.LoopbackTunnel, {}),
          Layer.mock(PreviewManager.PreviewManager, {
            isBrowserPartition: () => {
              throw new Error("unexpected browser partition lookup");
            },
          }),
          stub.fileSystem,
          Layer.mock(NetService.NetService, {}),
          Path.layer,
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.make(() => Effect.die("unexpected HTTP request")),
          ),
        ),
      ),
      Effect.forkScoped,
    );
  });

it.effect.each([false])(
  "stops backends together before flushing history and cancels Linux registration, stop defect=%s",
  (stopDefect) =>
    Effect.gen(function* () {
      const registrationStarted = yield* Deferred.make<void>();
      const releaseRegistration = yield* Deferred.make<void>();
      const releaseSnapShot = yield* Deferred.make<void>();
      const registrationStopped = yield* Deferred.make<void>();
      const windowStarted = yield* Deferred.make<void>();
      const firstStopStarted = yield* Deferred.make<void>();
      const secondStopStarted = yield* Deferred.make<void>();
      const releaseStops = yield* Deferred.make<void>();
      const historyStarted = yield* Deferred.make<void>();
      const releaseHistory = yield* Deferred.make<void>();
      const tokenRequested = yield* Deferred.make<void>();
      const signalsTakenOver = yield* Deferred.make<void>();
      const events: string[] = [];
      const app = yield* runStubbedDesktop({
        localEnvironmentEnabled: true,
        environment: {},
        fileSystem: FileSystem.layerNoop({}),
        record: (event) =>
          Effect.sync(() => {
            events.push(event);
          }),
        windowStarted,
        tokenRequested,
        signalsTakenOver,
        initializeSnapShot: Deferred.await(releaseSnapShot),
        registerLinuxUrlHandler: Deferred.succeed(registrationStarted, undefined).pipe(
          Effect.andThen(Deferred.await(releaseRegistration)),
          Effect.ensuring(Deferred.succeed(registrationStopped, undefined)),
        ),
        backends: [
          {
            stop: () =>
              Deferred.succeed(firstStopStarted, undefined).pipe(
                Effect.andThen(Deferred.await(releaseStops)),
                Effect.andThen(stopDefect ? Effect.die("stop defect") : Effect.void),
              ),
          },
          {
            stop: () =>
              Deferred.succeed(secondStopStarted, undefined).pipe(
                Effect.andThen(Deferred.await(releaseStops)),
              ),
          },
        ],
        flushRendererHistory: Deferred.succeed(historyStarted, undefined).pipe(
          Effect.andThen(Deferred.await(releaseHistory)),
          Effect.asVoid,
        ),
      });
      yield* Deferred.await(registrationStarted);
      // Window creation must not wait on capture shortcut registration.
      yield* Deferred.await(windowStarted);
      // Signal takeover waits until startup finishes so a blocked boot can still be interrupted.
      assert.isFalse(yield* Deferred.isDone(signalsTakenOver));
      yield* Deferred.succeed(releaseSnapShot, undefined);
      yield* Deferred.await(tokenRequested);
      yield* Deferred.await(signalsTakenOver);
      // The backend spawns before menus, and its token is minted without waiting for the renderer.
      assert.deepEqual(
        events.filter((event) => event !== "token"),
        ["identity", "ready", "identity", "backend", "menu", "tray", "window"],
      );
      assert.isAbove(events.indexOf("token"), events.indexOf("backend"));
      assert.isFalse(yield* Deferred.isDone(registrationStopped));
      const shutdown = yield* DesktopShutdown.DesktopShutdown;
      yield* shutdown.request;
      yield* Deferred.await(firstStopStarted);
      yield* Deferred.await(secondStopStarted);
      assert.isFalse(yield* Deferred.isDone(historyStarted));
      // A backend still running would publish the Serve route again.
      assert.notInclude(events, "serve-retired");
      assert.isFalse(yield* shutdown.isComplete);
      yield* Deferred.succeed(releaseStops, undefined);
      yield* Deferred.await(historyStarted);
      assert.include(events, "serve-retired");
      assert.isFalse(yield* shutdown.isComplete);
      yield* Deferred.succeed(releaseHistory, undefined);
      const result = yield* Fiber.await(app);
      assert.equal(Exit.isFailure(result), stopDefect);
      assert.isTrue(yield* shutdown.isComplete);
      assert.isTrue(yield* Deferred.isDone(registrationStopped));
    }).pipe(Effect.provide(DesktopShutdown.layer)),
);

it.effect("refreshes an upstream t3 launcher and accepts t3 <dir> with Local environment off", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-app-" });
    const launcher = DesktopCliShim.launcherPath({
      path,
      baseDir,
      platform: "linux",
    } as DesktopEnvironment.DesktopEnvironment["Service"]);
    const removedAppImage = path.join(baseDir, "MI-Code-0.1.6-x86_64.AppImage");
    const updatedAppImage = path.join(baseDir, "MI-Code-0.1.7-x86_64.AppImage");
    yield* fs.makeDirectory(path.dirname(launcher), { recursive: true });
    yield* fs.writeFileString(
      launcher,
      DesktopCliShim.renderCliShim({
        target: { kind: "appimage", appImage: removedAppImage, executableName: "t3code" },
        shimPath: launcher,
        t3Home: baseDir,
      }).replace("Written by MI Code:", "Written by T3 Code:"),
    );
    yield* fs.writeFileString(updatedAppImage, "", { mode: 0o755 });
    const windowStarted = yield* Deferred.make<void>();
    const activationStarted = yield* Deferred.make<void>();

    const app = yield* runStubbedDesktop({
      localEnvironmentEnabled: false,
      activationStarted,
      environment: {
        path,
        baseDir,
        serverRoot: path.join(baseDir, "resources", "app.asar"),
        appImagePath: Option.some(updatedAppImage),
      },
      fileSystem: Layer.succeed(FileSystem.FileSystem, fs),
      record: () => Effect.void,
      windowStarted,
      registerLinuxUrlHandler: Effect.void,
    });
    yield* Deferred.await(windowStarted);
    yield* (yield* DesktopShutdown.DesktopShutdown).request;
    yield* Fiber.join(app);

    const content = yield* fs.readFileString(launcher);
    assert.include(
      content,
      `app='${updatedAppImage}'`,
      "startup left the t3 launcher pointing at the removed AppImage",
    );
    assert.isTrue(
      yield* Deferred.isDone(activationStarted),
      "startup left the t3 <dir> control socket closed",
    );
  }).pipe(Effect.provide(Layer.mergeAll(DesktopShutdown.layer, NodeServices.layer))),
);

it.effect.each(["Turn off and open", "Quit"])(
  "never starts a second server while the background service owns the home: %s",
  (choice) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-service-" });
      const stateDir = path.join(baseDir, "userdata");
      yield* fs.makeDirectory(stateDir);
      yield* fs.writeFileString(
        path.join(stateDir, "server-runtime.json"),
        JSON.stringify({ pid: process.pid, port: 3773, serviceManaged: true }),
      );
      const lock = new NodeSqlite.DatabaseSync(path.join(stateDir, "server-owner.sqlite"));
      yield* Effect.addFinalizer(() => Effect.sync(() => lock.close()));
      lock.exec("BEGIN EXCLUSIVE;");

      const events: string[] = [];
      const ready = yield* Deferred.make<void>();
      const app = yield* runStubbedDesktop({
        localEnvironmentEnabled: true,
        answerDialog: ({ buttons = [] }) => {
          assert.include(buttons, choice);
          return buttons.indexOf(choice);
        },
        environment: { platform: "win32", isPackaged: false, path, baseDir, stateDir },
        fileSystem: Layer.succeed(FileSystem.FileSystem, fs),
        record: (event) =>
          Effect.suspend(() => {
            events.push(event);
            return event === "ready" ? Deferred.succeed(ready, undefined) : Effect.void;
          }),
        windowStarted: yield* Deferred.make<void>(),
        registerLinuxUrlHandler: Effect.void,
      });
      yield* Deferred.await(ready);
      yield* TestClock.adjust("1 minute");
      yield* (yield* DesktopShutdown.DesktopShutdown).request;
      yield* Fiber.join(app);

      assert.notInclude(events, "backend");
      assert.equal(events.includes("window"), choice === "Turn off and open");
      assert.equal(events.includes("quit"), choice === "Quit");
    }).pipe(Effect.provide(Layer.mergeAll(DesktopShutdown.layer, NodeServices.layer))),
);
