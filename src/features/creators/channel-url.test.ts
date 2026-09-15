import { describe, expect, it } from "vitest";
import {
  buildChannelUrl,
  detectPlatformFromUrl,
  parseChannelHandleInput,
  resolveChannelUrl,
} from "./channel-url";

describe("buildChannelUrl", () => {
  it("builds the canonical URL for every known platform", () => {
    expect(buildChannelUrl("youtube", "arjancodes")).toBe(
      "https://youtube.com/@arjancodes",
    );
    expect(buildChannelUrl("instagram", "arjancodes")).toBe(
      "https://instagram.com/arjancodes",
    );
    expect(buildChannelUrl("tiktok", "arjancodes")).toBe(
      "https://tiktok.com/@arjancodes",
    );
    expect(buildChannelUrl("linkedin", "arjancodes")).toBe(
      "https://linkedin.com/in/arjancodes",
    );
  });

  it("maps twitter to x.com", () => {
    expect(buildChannelUrl("twitter", "arjancodes")).toBe(
      "https://x.com/arjancodes",
    );
  });

  it("uses the subdomain form for substack", () => {
    expect(buildChannelUrl("substack", "arjancodes")).toBe(
      "https://arjancodes.substack.com",
    );
  });

  it("returns null for the 'other' platform", () => {
    expect(buildChannelUrl("other", "arjancodes")).toBeNull();
  });

  it("strips a single leading @ before building the URL", () => {
    expect(buildChannelUrl("youtube", "@arjancodes")).toBe(
      "https://youtube.com/@arjancodes",
    );
    expect(buildChannelUrl("instagram", "@arjancodes")).toBe(
      "https://instagram.com/arjancodes",
    );
    expect(buildChannelUrl("substack", "@arjancodes")).toBe(
      "https://arjancodes.substack.com",
    );
  });

  it("strips only the first @ from a double-prefixed handle", () => {
    expect(buildChannelUrl("instagram", "@@arjancodes")).toBe(
      "https://instagram.com/@arjancodes",
    );
  });

  it("trims surrounding whitespace before stripping the @", () => {
    expect(buildChannelUrl("twitter", "  @arjancodes  ")).toBe(
      "https://x.com/arjancodes",
    );
    expect(buildChannelUrl("tiktok", "\tarjancodes\n")).toBe(
      "https://tiktok.com/@arjancodes",
    );
  });

  it("returns null for an empty or whitespace-only handle", () => {
    expect(buildChannelUrl("youtube", "")).toBeNull();
    expect(buildChannelUrl("youtube", "   ")).toBeNull();
    expect(buildChannelUrl("substack", "\n\t ")).toBeNull();
  });

  it("returns null when the handle is nothing but an @", () => {
    expect(buildChannelUrl("instagram", "@")).toBeNull();
    expect(buildChannelUrl("instagram", "  @  ")).toBeNull();
  });

  it("returns null for 'other' even when the handle is empty", () => {
    expect(buildChannelUrl("other", "")).toBeNull();
  });

  it("returns null when the handle contains a slash, colon, or whitespace", () => {
    expect(
      buildChannelUrl("substack", "https://substack.com/@arjancodes"),
    ).toBeNull();
    expect(buildChannelUrl("youtube", "arjan:codes")).toBeNull();
    expect(buildChannelUrl("instagram", "arjan codes")).toBeNull();
  });

  it("returns null for a substack handle containing a dot", () => {
    expect(buildChannelUrl("substack", "open.substack.com")).toBeNull();
  });

  it("allows a dot in a handle for other platforms", () => {
    expect(buildChannelUrl("instagram", "arjan.codes")).toBe(
      "https://instagram.com/arjan.codes",
    );
  });
});

describe("parseChannelHandleInput", () => {
  it("passes a plain typed handle through unchanged", () => {
    expect(parseChannelHandleInput("youtube", "@arjancodes")).toEqual({
      handle: "@arjancodes",
      url: null,
    });
    expect(parseChannelHandleInput("instagram", "arjancodes")).toEqual({
      handle: "arjancodes",
      url: null,
    });
  });

  it("extracts a youtube handle from a channel URL", () => {
    for (const value of [
      "https://youtube.com/@arjancodes",
      "http://youtube.com/@arjancodes",
      "https://www.youtube.com/@arjancodes",
      "youtube.com/@arjancodes",
      "https://youtube.com/@arjancodes/",
      "https://youtube.com/@arjancodes/videos",
      "https://youtube.com/@arjancodes?si=abc123",
    ]) {
      expect(parseChannelHandleInput("youtube", value)).toEqual({
        handle: "@arjancodes",
        url: "https://youtube.com/@arjancodes",
      });
    }
  });

  it("extracts an instagram handle from a profile URL", () => {
    expect(
      parseChannelHandleInput(
        "instagram",
        "https://www.instagram.com/arjancodes/",
      ),
    ).toEqual({
      handle: "arjancodes",
      url: "https://instagram.com/arjancodes",
    });
  });

  it("extracts a tiktok handle from a profile URL", () => {
    expect(
      parseChannelHandleInput("tiktok", "https://www.tiktok.com/@arjancodes"),
    ).toEqual({
      handle: "@arjancodes",
      url: "https://tiktok.com/@arjancodes",
    });
  });

  it("extracts a twitter handle from either x.com or twitter.com", () => {
    expect(
      parseChannelHandleInput("twitter", "https://x.com/arjancodes"),
    ).toEqual({
      handle: "arjancodes",
      url: "https://x.com/arjancodes",
    });
    expect(
      parseChannelHandleInput("twitter", "https://twitter.com/arjancodes"),
    ).toEqual({
      handle: "arjancodes",
      url: "https://x.com/arjancodes",
    });
  });

  it("extracts a substack handle from the subdomain, any path", () => {
    expect(
      parseChannelHandleInput("substack", "https://arjancodes.substack.com"),
    ).toEqual({
      handle: "arjancodes",
      url: "https://arjancodes.substack.com",
    });
    expect(
      parseChannelHandleInput(
        "substack",
        "https://arjancodes.substack.com/p/some-post",
      ),
    ).toEqual({
      handle: "arjancodes",
      url: "https://arjancodes.substack.com",
    });
  });

  it("extracts a substack handle from substack.com/@name", () => {
    expect(
      parseChannelHandleInput("substack", "https://substack.com/@arjancodes"),
    ).toEqual({
      handle: "arjancodes",
      url: "https://arjancodes.substack.com",
    });
  });

  it("extracts a substack handle from open.substack.com/pub/name", () => {
    expect(
      parseChannelHandleInput(
        "substack",
        "https://open.substack.com/pub/arjancodes",
      ),
    ).toEqual({
      handle: "arjancodes",
      url: "https://arjancodes.substack.com",
    });
  });

  it("never treats 'www' or 'open' as a substack handle on their own", () => {
    expect(
      parseChannelHandleInput("substack", "https://www.substack.com"),
    ).toEqual({
      handle: "https://www.substack.com",
      url: null,
    });
    expect(
      parseChannelHandleInput("substack", "https://open.substack.com"),
    ).toEqual({
      handle: "https://open.substack.com",
      url: null,
    });
  });

  it("extracts a linkedin handle from an /in/ profile URL", () => {
    expect(
      parseChannelHandleInput(
        "linkedin",
        "https://www.linkedin.com/in/arjancodes/",
      ),
    ).toEqual({
      handle: "arjancodes",
      url: "https://linkedin.com/in/arjancodes",
    });
  });

  it("leaves an unrecognized URL for a known platform as a plain handle", () => {
    expect(
      parseChannelHandleInput("youtube", "https://example.com/arjancodes"),
    ).toEqual({
      handle: "https://example.com/arjancodes",
      url: null,
    });
  });

  it("leaves a URL for a different known platform unchanged, without misparsing it", () => {
    expect(
      parseChannelHandleInput("youtube", "https://instagram.com/arjancodes"),
    ).toEqual({
      handle: "https://instagram.com/arjancodes",
      url: null,
    });
  });

  it("stores a pasted URL and shows the host as the handle for 'other'", () => {
    expect(
      parseChannelHandleInput("other", "https://www.example.com/arjan"),
    ).toEqual({
      handle: "example.com",
      url: "https://example.com/arjan",
    });
  });

  it("treats a plain typed handle for 'other' as text, not a URL", () => {
    expect(parseChannelHandleInput("other", "ArjanCodes")).toEqual({
      handle: "ArjanCodes",
      url: null,
    });
  });

  it("returns an empty handle and null url for empty input", () => {
    expect(parseChannelHandleInput("youtube", "   ")).toEqual({
      handle: "",
      url: null,
    });
  });
});

describe("detectPlatformFromUrl", () => {
  it("detects a known platform other than the one asked for", () => {
    expect(
      detectPlatformFromUrl("https://www.youtube.com/@arjancodes"),
    ).toEqual({ platform: "youtube", handle: "@arjancodes" });
    expect(
      detectPlatformFromUrl("https://open.substack.com/pub/arjancodes"),
    ).toEqual({ platform: "substack", handle: "arjancodes" });
  });

  it("returns null for a value that matches no known platform", () => {
    expect(detectPlatformFromUrl("https://example.com/arjancodes")).toBeNull();
  });

  it("returns null for a plain typed handle", () => {
    expect(detectPlatformFromUrl("arjancodes")).toBeNull();
  });
});

describe("resolveChannelUrl", () => {
  it("prefers the canonical URL built from platform and handle", () => {
    expect(
      resolveChannelUrl("youtube", "arjancodes", "https://example.com"),
    ).toBe("https://youtube.com/@arjancodes");
  });

  it("falls back to the stored URL when the platform has no known pattern", () => {
    expect(
      resolveChannelUrl("other", "example.com", "https://example.com"),
    ).toBe("https://example.com");
  });

  it("returns null when there is no canonical URL and no stored URL", () => {
    expect(resolveChannelUrl("other", "example.com", null)).toBeNull();
    expect(resolveChannelUrl("other", "example.com")).toBeNull();
  });
});
