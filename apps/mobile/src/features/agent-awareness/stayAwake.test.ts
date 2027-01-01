import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { createStayAwake } from "./stayAwake";

type Deps = Parameters<typeof createStayAwake>[0];
type Token = ReturnType<Deps["audio"]["acquireAudioSession"]>;

/** An iPhone whose audio session has one owner at a time, handed over as `audioSession` does. */
function makePhone() {
  let owner: Token | null = null;
  const free = new Set<() => void>();
  const phone = { playing: false, activations: 0, refuses: false };
  const audio: Deps["audio"] = {
    acquireAudioSession: (kind, onCancel) => {
      const token: Token = { kind, onCancel, released: false };
      const previous = owner;
      owner = token;
      if (previous !== null && !previous.released) previous.onCancel?.();
      return token;
    },
    activateAudioSession: async (token) => {
      phone.activations++;
      if (phone.refuses) throw new Error("iOS refused the session");
      return owner === token && !token.released;
    },
    isAudioSessionInUse: () => owner !== null && !owner.released,
    isAudioSessionOwner: (token) => owner === token && !token.released,
    onAudioSessionFree: (listener) => {
      free.add(listener);
      return () => free.delete(listener);
    },
    pauseAudioPlayer: (player) => player.pause(),
    releaseAudioSession: async (token) => {
      token.released = true;
      await Promise.resolve();
      if (owner !== token) return;
      owner = null;
      for (const listener of Array.from(free)) listener();
    },
  };
  const stayAwake = createStayAwake({
    audio,
    createSilentPlayer: () => ({
      loop: false,
      get playing() {
        return phone.playing;
      },
      play: () => void (phone.playing = true),
      pause: () => void (phone.playing = false),
    }),
    onError: () => {},
  });
  return Object.assign(phone, { audio, stayAwake });
}

const working = { environmentIds: [EnvironmentId.make("desk")], foreground: false };
const idle = { environmentIds: null, foreground: false };
const settled = async () => {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

it("stays silent in the app, plays outside it, and stops with the work", async () => {
  const phone = makePhone();
  phone.stayAwake.set({ ...working, foreground: true });
  await settled();
  expect(phone.playing).toBe(false);
  phone.stayAwake.set(working);
  await settled();
  expect(phone.playing).toBe(true);
  phone.stayAwake.set(idle);
  await settled();
  expect(phone.playing).toBe(false);
  expect(phone.audio.isAudioSessionInUse()).toBe(false);
});

it("leaves the app's own audio alone, and takes over when it ends", async () => {
  const phone = makePhone();
  let cancelled = false;
  const reading = phone.audio.acquireAudioSession("playback", () => {
    cancelled = true;
  });
  phone.stayAwake.set(working);
  await settled();
  expect(phone.playing).toBe(false);
  expect(cancelled).toBe(false);

  await phone.audio.releaseAudioSession(reading);
  await settled();
  expect(phone.playing).toBe(true);

  const recording = phone.audio.acquireAudioSession("recording");
  await settled();
  expect(phone.playing).toBe(false);
  expect(phone.audio.isAudioSessionOwner(recording)).toBe(true);
  phone.stayAwake.set(idle);
});

it("waits for the next refresh after iOS refuses, instead of asking again at once", async () => {
  const phone = makePhone();
  phone.refuses = true;
  phone.stayAwake.set(working);
  await settled();
  expect(phone.activations).toBe(1);
  phone.refuses = false;
  phone.stayAwake.set(working);
  await settled();
  expect(phone.playing).toBe(true);
  phone.stayAwake.set(idle);
});
