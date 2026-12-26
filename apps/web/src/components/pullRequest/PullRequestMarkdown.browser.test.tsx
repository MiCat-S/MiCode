import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { type AssetResource, SOURCE_CONTROL_MEDIA_ASSET } from "@t3tools/contracts/assets";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { PullRequestMarkdown, PullRequestMarkdownContext } from "./PullRequestMarkdown";

const requested = vi.hoisted(() => [] as Array<AssetResource | null>);
vi.mock(import("~/assets/assetUrls"), async (original) => ({
  ...(await original()),
  useAssetUrlState: (_environmentId, resource) => {
    requested.push(resource);
    return { _tag: "Loading" };
  },
}));

function setup() {
  requested.length = 0;
}

async function renderBody(
  host: string,
  options: { lineBreaks?: boolean; repository?: string; text?: string; pageUrl?: string } = {},
) {
  const { repository = null, text = "first line\nsecond line", pageUrl, ...props } = options;
  const context: ComponentProps<typeof PullRequestMarkdownContext>["value"] = {
    extensions: pageUrl ? { mediaPage: { provider: host, url: pageUrl } } : {},
    lineBreaks: sourceControlClients.get(host).hardLineBreaks ?? false,
    threadRef: null,
    repository,
  };
  return render(
    <PullRequestMarkdownContext value={context}>
      <PullRequestMarkdown
        text={text}
        cwd="/repo"
        environmentId={EnvironmentId.make("local")}
        {...props}
      />
    </PullRequestMarkdownContext>,
  );
}

it.each(["github"])("%s breaks a single newline", async (host) => {
  await using screen = await renderBody(host);
  await expect.element(screen.getByText(/first line/)).toBeInTheDocument();
  expect(screen.container.querySelectorAll("p br")).toHaveLength(1);
});

it.each(["gitlab"])("%s joins a single newline", async (host) => {
  await using screen = await renderBody(host);
  await expect.element(screen.getByText(/first line/)).toBeInTheDocument();
  expect(screen.container.querySelectorAll("p br")).toHaveLength(0);
});

it("keeps issue and PR paths out of the viewer's workspace", async () => {
  setup();
  const environmentId = EnvironmentId.make("local");
  await using screen = await render(
    <PullRequestMarkdown
      text={[
        "Check `~/.agents/skills` and `~/.cursor/skills`, then /tmp/example.ts.",
        "[local](src/main.ts) and [online](https://example.com/docs)",
        "![screenshot](./shot.png)",
      ].join("\n\n")}
      cwd="/repo"
      environmentId={environmentId}
      threadRef={{ environmentId, threadId: ThreadId.make("review") }}
    />,
  );
  await expect.element(screen.getByRole("link", { name: "online" })).toBeInTheDocument();
  expect(screen.container.textContent).toContain(
    "Check ~/.agents/skills and ~/.cursor/skills, then /tmp/example.ts.",
  );
  expect(screen.container.querySelectorAll("a")).toHaveLength(1);
  expect(requested.some((resource) => resource?._tag === "media-file")).toBe(false);
});

it("loads the body's host media in the pull request's repository, not the checkout's", async () => {
  setup();
  const image = "https://github.com/user-attachments/assets/7195f963-51a9-4331-be74-3e06be760422";
  const video = "https://github.com/user-attachments/assets/2f8c1a90-1b2c-4d5e-8f90-abcdef123456";
  await using _screen = await renderBody("github", {
    repository: "enterprise/private",
    text: `![shot](${image})\n\n${video}`,
  });
  await vi.waitFor(() =>
    expect(requested).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          cwd: "/repo",
          url: expect.stringContaining("7195f963"),
          repository: "enterprise/private",
        }),
        expect.objectContaining({
          cwd: "/repo",
          url: expect.stringContaining("2f8c1a90"),
          repository: "enterprise/private",
        }),
      ]),
    ),
  );
});

it("waits for a click before creating a player for an external video", async () => {
  const url = "https://media.example.com/demo.mp4";
  const session = cdp();
  const paused = vi.fn();
  session.on("Fetch.requestPaused", paused);
  try {
    // Hold the metadata request so a failed lookup cannot replace the player with its error view.
    await session.send("Fetch.enable", { patterns: [{ urlPattern: url }] });
    await using screen = await renderBody("github", { text: url });
    const load = screen.getByRole("button", { name: /Load video from media\.example\.com/ });
    await expect.element(load).toBeVisible();
    expect(screen.container.querySelector("video")).toBeNull();
    expect(paused).not.toHaveBeenCalled();
    await load.click();
    await vi.waitFor(() => expect(paused).toHaveBeenCalled());
    await expect.element(screen.getByLabelText("Pull request video")).toHaveAttribute("src", url);
  } finally {
    session.off("Fetch.requestPaused", paused);
    await session.send("Fetch.disable");
  }
});

it("asks before a GitLab upload path on a site other than the merge request's", async () => {
  setup();
  const upload = `/group/app/uploads/${"0123456789abcdef".repeat(2)}`;
  await using screen = await renderBody("gitlab", {
    pageUrl: "https://gitlab.example.com/group/app/-/merge_requests/3",
    text: [
      `![own](https://gitlab.example.com${upload}/own.png)`,
      `![other](https://tracker.example.com${upload}/other.png)`,
      `https://tracker.example.com${upload}/other.mp4`,
    ].join("\n\n"),
  });
  await expect
    .element(screen.getByRole("button", { name: "Load image from tracker.example.com · other" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Load video from tracker.example.com" }))
    .toBeVisible();
  const urls = requested.flatMap((resource) =>
    resource?._tag === SOURCE_CONTROL_MEDIA_ASSET ? [resource.url] : [],
  );
  expect(new Set(urls)).toEqual(new Set([`https://gitlab.example.com${upload}/own.png`]));
});

it("decodes a media link label's character references as the host does", async () => {
  const url = "https://example.com/shot.png";
  const session = cdp();
  try {
    await session.send("Fetch.enable", { patterns: [{ urlPattern: url }] });
    await using screen = await renderBody("github", { text: `[Fix &amp; demo](${url})` });
    await screen.getByRole("button", { name: "Load image from example.com · Fix & demo" }).click();
    await expect
      .element(screen.getByRole("img", { name: "Fix & demo" }))
      .toHaveAttribute("src", url);
  } finally {
    await session.send("Fetch.disable");
  }
});
