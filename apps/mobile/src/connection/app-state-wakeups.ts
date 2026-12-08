import type { Wakeups } from "@t3tools/client-runtime/connection";

const MOBILE_LONG_BACKGROUND_AFTER_MS = 10_000;

export type MobileApplicationActiveWakeup = Extract<
  Wakeups.ConnectionWakeup,
  "application-active-probe" | "application-active-long"
>;

export function mobileApplicationActiveWakeup(
  backgroundedAtMs: number | null,
  activeAtMs: number,
  inactiveAtMs: number | null,
): MobileApplicationActiveWakeup | null {
  const suspendedAtMs = inactiveAtMs ?? backgroundedAtMs;
  if (suspendedAtMs === null) return null;
  if (activeAtMs - suspendedAtMs >= MOBILE_LONG_BACKGROUND_AFTER_MS)
    return "application-active-long";
  // Short periods in Control Center or the app switcher do not suspend the app.
  return backgroundedAtMs === null ? null : "application-active-probe";
}
