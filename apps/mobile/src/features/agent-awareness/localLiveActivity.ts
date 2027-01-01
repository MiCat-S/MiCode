import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { createAudioPlayer } from "expo-audio";
import { AppState, Platform } from "react-native";

import type { MessageResolver } from "../../i18n/messages";
import * as AudioSession from "../../lib/audioSession";
import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom } from "../../state/preferences";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { environmentProjects } from "../../state/projects";
import { environmentThreadShells } from "../../state/threads";
import { publishAgentActivityWidget } from "../../widgets/publishAgentActivityWidget";
import {
  dismissEndedAgentLiveActivities,
  getAgentLiveActivities,
  startAgentLiveActivity,
} from "./agentLiveActivity";
import { supportsAgentAwarenessPush } from "./capabilities";
import { createLiveActivityCard, type LiveActivityCardDeps } from "./liveActivityCard";
import { connectingAgentActivity, localAgentActivity } from "./localAgentActivity";
import { liveActivityEnvironmentAtom } from "./liveActivityEnvironment";
import { createStayAwake } from "./stayAwake";

/** Streaming touches the thread list many times a second, and the card needs none of that. */
const REFRESH_AFTER_CHANGE_MS = 1_000;
/** Renews a shown card and restarts what iOS stopped. Runs only while a card is up. */
const REFRESH_SHOWN_MS = 30_000;
/** A card left from the last launch keeps its rows until the threads are known again. */
const LAUNCH_SETTLES_MS = 15_000;

/** Live Activities need the widget extension, which Personal Team builds leave out. */
const supported = () => Platform.OS === "ios" && supportsAgentAwarenessPush();

let arm: ReturnType<typeof createLiveActivityCard>["arm"] | null = null;
let resolve: MessageResolver | undefined;
let onLanguageChange: (() => void) | null = null;
let projectTitles: ReadonlyMap<string, string> = new Map();

function readThreads({ staleEnvironments, tracked }: Parameters<LiveActivityCardDeps["read"]>[0]) {
  return localAgentActivity({
    threads: appAtomRegistry.get(environmentThreadShells.threadShellsAtom),
    projectTitle: (environmentId, projectId) => projectTitles.get(`${environmentId}/${projectId}`),
    environmentId: appAtomRegistry.get(liveActivityEnvironmentAtom) ?? null,
    staleEnvironments,
    tracked,
    nowMs: Date.now(),
    ...(resolve ? { resolve } : {}),
  });
}

/** Runs the Dynamic Island card for the life of the app. Returns its cleanup. */
export function startLocalLiveActivity(): () => void {
  if (!supported() || arm !== null) return () => {};
  const stayAwake = createStayAwake({
    audio: AudioSession,
    createSilentPlayer: () => createAudioPlayer(require("../../../assets/silence.m4a")),
    onError: (error) => {
      if (__DEV__) console.warn("[live-activity] could not stay awake", error);
    },
  });
  let foreground = AppState.currentState !== "background";
  let awakeFor: ReadonlyArray<EnvironmentId> | null = null;
  let settled = false;
  let pending: ReturnType<typeof setTimeout> | null = null;
  let renewal: ReturnType<typeof setInterval> | null = null;

  const activity = createLiveActivityCard({
    now: () => Date.now(),
    cards: () => {
      try {
        return getAgentLiveActivities();
      } catch {
        return [];
      }
    },
    start: (props, staleDate) => {
      try {
        return startAgentLiveActivity(props, staleDate);
      } catch {
        return null;
      }
    },
    read: readThreads,
    connectedEnvironments: () => appAtomRegistry.get(connectedEnvironmentIdsAtom),
    stayAwake: (environmentIds) => {
      awakeFor = environmentIds;
    },
    threadsKnown: () => settled,
    onWork: (aggregate) => {
      void publishAgentActivityWidget({ kind: "snapshot", aggregate }).catch(() => {});
    },
  });
  const apply = (change: () => void) => {
    change();
    stayAwake.set({ environmentIds: awakeFor, foreground });
    if (activity.isShown()) {
      renewal ??= setInterval(() => apply(activity.refresh), REFRESH_SHOWN_MS);
    } else if (renewal !== null) {
      clearInterval(renewal);
      renewal = null;
    }
  };
  arm = (environmentId, props) => apply(() => activity.arm(environmentId, props));
  const refreshSoon = () => {
    pending ??= setTimeout(() => {
      pending = null;
      apply(activity.refresh);
    }, REFRESH_AFTER_CHANGE_MS);
  };
  const settle = () => {
    settled = true;
    refreshSoon();
  };

  onLanguageChange = refreshSoon;
  const launch = setTimeout(settle, LAUNCH_SETTLES_MS);
  const cleanups = [
    appAtomRegistry.subscribe(environmentThreadShells.threadShellsAtom, refreshSoon),
    appAtomRegistry.subscribe(liveActivityEnvironmentAtom, refreshSoon),
    appAtomRegistry.subscribe(
      connectedEnvironmentIdsAtom,
      (ids) => {
        if (ids.length > 0) settle();
        else refreshSoon();
      },
      { immediate: true },
    ),
    appAtomRegistry.subscribe(
      environmentProjects.projectsAtom,
      (projects) => {
        projectTitles = new Map(
          projects.map((project) => [`${project.environmentId}/${project.id}`, project.title]),
        );
        refreshSoon();
      },
      { immediate: true },
    ),
    appAtomRegistry.subscribe(
      mobilePreferencesAtom,
      (preferences) => {
        if (!AsyncResult.isSuccess(preferences)) return;
        apply(() => activity.setEnabled(preferences.value.liveActivitiesEnabled !== false));
      },
      { immediate: true },
    ),
  ];
  // "inactive" is Control Center or the app switcher, which the app may still return from.
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "inactive") return;
    foreground = state !== "background";
    if (foreground) {
      try {
        dismissEndedAgentLiveActivities();
      } catch {
        // Only leaves an ended card on the Lock Screen until iOS clears it.
      }
    }
    apply(() => activity.setForeground(foreground));
  });

  return () => {
    clearTimeout(launch);
    if (pending !== null) clearTimeout(pending);
    if (renewal !== null) clearInterval(renewal);
    for (const cleanup of cleanups) cleanup();
    appState.remove();
    stayAwake.set({ environmentIds: null, foreground: true });
    arm = null;
    onLanguageChange = null;
  };
}

/** The extension runs without the app's catalogs, so the card carries its words in this language. */
export function setLiveActivityLanguage(messages: MessageResolver): void {
  resolve = messages;
  onLanguageChange?.();
}

/** Puts the card up for work this phone just started, while the app can still start one. */
export function armLocalLiveActivity(input: {
  readonly environmentId: EnvironmentId;
  readonly threadTitle: string;
  readonly projectTitle: string;
}): void {
  const filter = appAtomRegistry.get(liveActivityEnvironmentAtom);
  if (arm === null || (filter && filter !== input.environmentId)) return;
  arm(
    input.environmentId,
    connectingAgentActivity({ ...input, nowMs: Date.now(), ...(resolve ? { resolve } : {}) }),
  );
}
