import { EnvironmentAuthInvalidError } from "@t3tools/contracts";
import { RelayEnvironmentConnectNotAuthorizedError } from "@t3tools/contracts/relay";
import { describe, expect, it } from "@effect/vitest";

import {
  mapManagedRelayError,
  mapRemoteDpopEnvironmentError,
  mapRemoteEnvironmentError,
} from "./errors.ts";
import { ManagedRelayRequestFailedError } from "../relay/managedRelay.ts";

describe("mapManagedRelayError", () => {
  it("retries a tunnel that is still being set up, and blocks other refusals", () => {
    const mapConnectRefusal = (reason: RelayEnvironmentConnectNotAuthorizedError["reason"]) => {
      const relayError = new RelayEnvironmentConnectNotAuthorizedError({
        code: "environment_connect_not_authorized",
        reason,
        traceId: "trace-connect-refused",
      });
      return mapManagedRelayError(
        new ManagedRelayRequestFailedError({
          action: "connect relay environment",
          cause: relayError,
          relayError,
        }),
      );
    };

    expect(mapConnectRefusal("managed_endpoint_allocation_not_ready")).toMatchObject({
      _tag: "ConnectionTransientError",
      reason: "endpoint-unavailable",
      detail: "The environment's T3 Connect tunnel is still being set up.",
      traceId: "trace-connect-refused",
    });
    expect(mapConnectRefusal("endpoint_provider_not_managed")).toMatchObject({
      _tag: "ConnectionBlockedError",
      reason: "permission",
      detail: expect.stringContaining("turn T3 Connect on"),
    });
    expect(mapConnectRefusal(undefined)).toMatchObject({
      _tag: "ConnectionBlockedError",
      reason: "permission",
    });
  });
});

it("retries a reported clock mismatch without treating a refused client as retryable", () => {
  const invalid = new EnvironmentAuthInvalidError({
    code: "auth_invalid",
    reason: "invalid_credential",
    traceId: "auth-failure",
  });
  const clockSkew = new EnvironmentAuthInvalidError({
    ...invalid,
    dpopFailureReason: "time_window",
  });
  for (const map of [mapRemoteEnvironmentError, mapRemoteDpopEnvironmentError]) {
    expect(map(clockSkew, "direct")).toMatchObject({
      _tag: "ConnectionTransientError",
      failureCause: "clock_skew",
      traceId: "auth-failure",
    });
    expect(map(invalid, "direct")).toMatchObject({
      _tag: "ConnectionBlockedError",
      reason: "authentication",
    });
  }
});
