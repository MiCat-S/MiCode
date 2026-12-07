import { describe, expect, it } from "vite-plus/test";
import { needsRemoteMediaConsent, pullRequestMediaUri } from "./pullRequestMediaSource";

describe("PR media previews", () => {
  it("loads forge and local media right away but asks before other hosts", () => {
    expect(needsRemoteMediaConsent("https://github.com/user-attachments/assets/abc-123")).toBe(
      false,
    );
    expect(needsRemoteMediaConsent("http://192.168.1.20/shot.png")).toBe(false);
    expect(needsRemoteMediaConsent("https://tracker.example.com/pixel.png")).toBe(true);
  });

  it("loads media directly when the connected server will not proxy its host", () => {
    const source = "https://source.tanstack.com/acme/app/assets/shot.png";
    expect(pullRequestMediaUri(source, true, { _tag: "Failure", reason: "failed" })).toEqual({
      uri: source,
      proxied: false,
      unavailable: false,
    });
    expect(pullRequestMediaUri(source, true, { _tag: "Failure", reason: "disconnected" })).toEqual({
      uri: null,
      proxied: true,
      unavailable: true,
    });
    expect(pullRequestMediaUri(source, true, { _tag: "Loading" })).toEqual({
      uri: null,
      proxied: true,
      unavailable: false,
    });
  });
});
