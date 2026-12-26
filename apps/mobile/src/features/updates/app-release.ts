import { CLI_RELEASES_PAGE_URL } from "@t3tools/shared/cliRelease";
import { compareSemverVersions } from "@t3tools/shared/semver";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as Application from "expo-application";
import { AppState, Platform } from "react-native";

import { appAtomRegistry } from "../../state/atom-registry";
import { loadMobilePreferences } from "../../state/preferences";

export interface AppRelease {
  readonly version: string;
  readonly url: string;
}

// MI Code's phone packages carry the app's own version in these names. A release's tag is the
// desktop version, and a release repeats the last package of a platform it did not rebuild.
const PACKAGE_NAME =
  Platform.OS === "ios"
    ? /MI-Code-iOS-(\d+\.\d+\.\d+)-unsigned\.ipa/
    : /MI-Code-(\d+\.\d+\.\d+)-android-arm64\.apk/;
const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;

async function findNewerRelease(signal: AbortSignal): Promise<AppRelease | null> {
  // Public release pages avoid the anonymous API quota shared by devices on the same network.
  const read = async (path: string, accept: string) => {
    const response = await fetch(`${CLI_RELEASES_PAGE_URL}/${path}`, {
      signal,
      headers: { Accept: accept },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}.`);
    return response;
  };
  const latest: { readonly tag_name?: unknown } = await (
    await read("latest", "application/json")
  ).json();
  if (typeof latest.tag_name !== "string") throw new Error("GitHub named no latest release.");
  const tag = encodeURIComponent(latest.tag_name);
  const assets = await (await read(`expanded_assets/${tag}`, "text/html")).text();
  if (!assets.includes("/releases/download/")) throw new Error("GitHub listed no release files.");
  const version = PACKAGE_NAME.exec(assets)?.[1];
  const installed = Application.nativeApplicationVersion;
  return version && installed && compareSemverVersions(version, installed) > 0
    ? { version, url: `${CLI_RELEASES_PAGE_URL}/tag/${tag}` }
    : null;
}

class AppReleaseCheckError extends Schema.TaggedError<AppReleaseCheckError>()(
  "AppReleaseCheckError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not check GitHub for a newer app version.";
  }
}

export const appReleaseCheckAtom = Atom.fn((_: void) =>
  Effect.tryPromise({
    try: findNewerRelease,
    catch: (cause) => new AppReleaseCheckError({ cause }),
  }).pipe(
    Effect.timeout("20 seconds"),
    Effect.map((release) => ({ release, checkedAtMs: Date.now() })),
  ),
).pipe(Atom.keepAlive, Atom.withLabel("mobile:app-release-check"));

/** The newer MI Code package the last successful check found. */
export const availableAppReleaseAtom = Atom.make((get): AppRelease | null =>
  Option.match(AsyncResult.value(get(appReleaseCheckAtom)), {
    onNone: () => null,
    onSome: ({ release }) => release,
  }),
).pipe(Atom.withLabel("mobile:available-app-release"));

/** Checks at launch, then when the app returns a day or more after the last answer. */
export function installAppReleaseChecks(): () => void {
  if (__DEV__) return () => undefined;
  const checkWhenDue = async () => {
    if ((await loadMobilePreferences())?.checkForAppReleases === false) return;
    const last = appAtomRegistry.get(appReleaseCheckAtom);
    if (last.waiting) return;
    if (AsyncResult.isSuccess(last) && Date.now() - last.value.checkedAtMs < RECHECK_AFTER_MS) {
      return;
    }
    appAtomRegistry.set(appReleaseCheckAtom, undefined);
  };
  void checkWhenDue();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") void checkWhenDue();
  });
  return () => subscription.remove();
}
