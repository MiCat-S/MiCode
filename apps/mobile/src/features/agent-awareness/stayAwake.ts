import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { setBackgroundUse } from "@t3tools/client-runtime/connection";

import type * as AudioSession from "../../lib/audioSession";

interface SilentPlayer {
  readonly playing: boolean;
  loop: boolean;
  play(): void;
  pause(deactivateSession?: boolean): void;
}

/**
 * Keeps the iOS app running after the user leaves it. iOS only does that for an app that plays
 * audio, so this loops a silent clip, mixed with whatever else plays. It yields to the app's own
 * playback and recording, which keep the app running themselves.
 */
export function createStayAwake(deps: {
  readonly audio: Pick<
    typeof AudioSession,
    | "acquireAudioSession"
    | "activateAudioSession"
    | "isAudioSessionInUse"
    | "isAudioSessionOwner"
    | "onAudioSessionFree"
    | "pauseAudioPlayer"
    | "releaseAudioSession"
  >;
  readonly createSilentPlayer: () => SilentPlayer;
  readonly onError: (error: unknown) => void;
}) {
  const { audio } = deps;
  const work = Symbol("live-activity");
  let player: SilentPlayer | null = null;
  let session: ReturnType<typeof AudioSession.acquireAudioSession> | null = null;
  let stopWatching: (() => void) | null = null;

  const release = (held: typeof session) => {
    if (held === null || session !== held) return;
    session = null;
    if (player !== null) audio.pauseAudioPlayer(player);
    void audio.releaseAudioSession(held).catch(() => {});
  };

  const play = async () => {
    // A phone call pauses the clip and keeps the session, so playing again is enough.
    if (session !== null && audio.isAudioSessionOwner(session)) {
      if (player?.playing === false) player.play();
      return;
    }
    if (audio.isAudioSessionInUse()) return;
    const held = audio.acquireAudioSession("playback", () => release(held));
    if (!audio.isAudioSessionOwner(held)) return;
    session = held;
    try {
      const active = await audio.activateAudioSession(held, {
        backgroundPlayback: true,
        mixWithOthers: true,
      });
      if (!active || session !== held) return;
      if (player === null) {
        player = deps.createSilentPlayer();
        player.loop = true;
      }
      player.play();
    } catch (error) {
      deps.onError(error);
      if (session !== held) return;
      // Giving the session back must not count as another owner leaving it, which would try again
      // at once. The card's next refresh does.
      unwatch();
      release(held);
    }
  };

  const unwatch = () => {
    stopWatching?.();
    stopWatching = null;
  };

  return {
    /** Called again while it lasts, it also restarts a clip that iOS stopped. */
    set(input: {
      readonly environmentIds: ReadonlyArray<EnvironmentId> | null;
      readonly foreground: boolean;
    }) {
      setBackgroundUse(work, input.environmentIds ?? []);
      if (input.environmentIds !== null && !input.foreground) {
        stopWatching ??= audio.onAudioSessionFree(() => void play());
        void play();
        return;
      }
      unwatch();
      release(session);
    },
  };
}
