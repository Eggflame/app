import { describe, expect, it } from "vitest";
import {
  detectPlatformFromPostUrl,
  postLinkLabel,
  resolveChannelForPostUrl,
} from "@/features/deliverables/post-url";

describe("detectPlatformFromPostUrl", () => {
  it.each([
    ["https://youtube.com/watch?v=abc", "youtube"],
    ["https://www.youtube.com/watch?v=abc", "youtube"],
    ["https://m.youtube.com/watch?v=abc", "youtube"],
    ["https://youtu.be/abc", "youtube"],
    ["https://WWW.YouTube.com/shorts/abc", "youtube"],
    ["https://instagram.com/p/abc", "instagram"],
    ["https://www.instagram.com/reel/abc", "instagram"],
    ["https://www.tiktok.com/@name/video/123", "tiktok"],
    ["https://m.tiktok.com/v/123", "tiktok"],
    ["https://x.com/name/status/123", "twitter"],
    ["https://twitter.com/name/status/123", "twitter"],
    ["https://www.linkedin.com/posts/name_slug-activity-123", "linkedin"],
    ["https://linkedin.com/feed/update/urn:li:activity:123", "linkedin"],
    ["https://substack.com/@name/note/c-123", "substack"],
    ["https://open.substack.com/pub/name/p/slug", "substack"],
    ["https://name.substack.com/p/slug", "substack"],
  ] as const)("detects %s as %s", (url, platform) => {
    expect(detectPlatformFromPostUrl(url)).toBe(platform);
  });

  it("returns null for an unknown host", () => {
    expect(detectPlatformFromPostUrl("https://example.com/post/1")).toBeNull();
  });

  it("returns null for a lookalike host", () => {
    expect(
      detectPlatformFromPostUrl("https://notyoutube.com/watch"),
    ).toBeNull();
  });

  it("returns null for an invalid url", () => {
    expect(detectPlatformFromPostUrl("not a url")).toBeNull();
    expect(detectPlatformFromPostUrl("")).toBeNull();
  });
});

describe("resolveChannelForPostUrl", () => {
  const url = "https://youtube.com/watch?v=abc";

  it("resolves no channel when none matches the platform", () => {
    expect(
      resolveChannelForPostUrl(url, [{ id: "chn_1", platform: "instagram" }]),
    ).toEqual({ platform: "youtube", channelId: null });
  });

  it("resolves the channel when exactly one matches", () => {
    expect(
      resolveChannelForPostUrl(url, [
        { id: "chn_1", platform: "instagram" },
        { id: "chn_2", platform: "youtube" },
      ]),
    ).toEqual({ platform: "youtube", channelId: "chn_2" });
  });

  it("resolves no channel when two match", () => {
    expect(
      resolveChannelForPostUrl(url, [
        { id: "chn_1", platform: "youtube" },
        { id: "chn_2", platform: "youtube" },
      ]),
    ).toEqual({ platform: "youtube", channelId: null });
  });

  it("resolves nothing for an unknown host", () => {
    expect(
      resolveChannelForPostUrl("https://example.com/p", [
        { id: "chn_1", platform: "youtube" },
      ]),
    ).toEqual({ platform: null, channelId: null });
  });
});

describe("postLinkLabel", () => {
  it.each([
    ["https://www.youtube.com/watch?v=abc", "youtube", "YouTube video"],
    ["https://youtu.be/abc", "youtube", "YouTube video"],
    ["https://www.instagram.com/p/abc/", "instagram", "Instagram post"],
    [
      "https://www.tiktok.com/@priyaraman/video/1",
      "tiktok",
      "priyaraman · TikTok video",
    ],
    ["https://x.com/priyaraman/status/1", "twitter", "priyaraman · X post"],
    ["https://twitter.com/i", "twitter", "X post"],
    [
      "https://www.linkedin.com/posts/priyaraman_launch-1",
      "linkedin",
      "LinkedIn post",
    ],
    [
      "https://priyaraman.substack.com/p/post#comments",
      "substack",
      "priyaraman · Substack post",
    ],
    [
      "https://open.substack.com/pub/priyaraman/p/post",
      "substack",
      "Substack post",
    ],
    ["https://x.com/i/status/1", "twitter", "X post"],
    ["https://www.tiktok.com/@/video/1", "tiktok", "TikTok video"],
    ["https://www.instagram.com/p/status", "instagram", "Instagram post"],
    [
      "https://www.priyaraman.substack.com/p/post",
      "substack",
      "priyaraman · Substack post",
    ],
    [
      "https://substack.com/@priyaraman/note/c-1",
      "substack",
      "priyaraman · Substack post",
    ],
  ] as const)("labels %s without its URL", (url, platform, label) => {
    expect(postLinkLabel(url)).toEqual({ platform, label });
  });

  it.each(["https://example.com/a-long/path?x=1", "not a url"])(
    "falls back to View post for %s",
    (url) => {
      expect(postLinkLabel(url)).toEqual({
        platform: null,
        label: "View post",
      });
    },
  );
});
