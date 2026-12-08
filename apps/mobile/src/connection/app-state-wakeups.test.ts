import { describe, expect, it } from "@effect/vitest";

import { mobileApplicationActiveWakeup } from "./app-state-wakeups";

describe("mobileApplicationActiveWakeup", () => {
  it.each([
    ["brief inactive without background", null, 5_000, 0, null],
    ["lock without a background event", null, 10_000, 0, "application-active-long"],
    ["background just under 10 s", 0, 9_999, null, "application-active-probe"],
    ["late background event after locking", 9_900, 10_000, 0, "application-active-long"],
  ] as const)("%s", (_case, backgroundedAtMs, activeAtMs, inactiveAtMs, expected) => {
    expect(mobileApplicationActiveWakeup(backgroundedAtMs, activeAtMs, inactiveAtMs)).toBe(
      expected,
    );
  });
});
