import { describe, expect, it } from "vitest";
import {
  buildChannelUrl,
  channelDisplayHandle,
  detectPlatformFromUrl,
  parseChannelHandleInput,
  resolveChannelUrl,
  safeChannelUrl,
} from "./channel-url";

describe("buildChannelUrl", () => {
  it("rejects a plain handle that cannot form a valid host", () => {
    // "<" is a forbidden host code point in the WHATWG URL spec, so every
    // runtime rejects it (unlike IDNA edge cases, which vary by Node version).
    expect(buildChannelUrl("substack", "a<b")).toBeNull();
  });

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

  it("returns null for a plain handle containing a slash, colon, or whitespace", () => {
    expect(buildChannelUrl("youtube", "arjan:codes")).toBeNull();
    expect(buildChannelUrl("instagram", "arjan codes")).toBeNull();
    expect(buildChannelUrl("substack", "@foo/bar")).toBeNull();
  });

  it("links a URL-shaped handle as-is, without the platform prefix", () => {
    expect(buildChannelUrl("substack", "arjancodes.com")).toBe(
      "https://arjancodes.com",
    );
    expect(
      buildChannelUrl("substack", "https://substack.com/@arjancodes"),
    ).toBe("https://substack.com/@arjancodes");
    expect(buildChannelUrl("other", "www.example.com/blog")).toBe(
      "https://www.example.com/blog",
    );
  });

  it("keeps a dotted handle a handle when it starts with @", () => {
    expect(buildChannelUrl("instagram", "@arjan.codes")).toBe(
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
      handle: "substack.com",
      url: "https://substack.com",
    });
    expect(
      parseChannelHandleInput("substack", "https://open.substack.com"),
    ).toEqual({
      handle: "open.substack.com",
      url: "https://open.substack.com",
    });
  });

  it.each(["https://open.substack.com/about", "https://open.substack.com/pub"])(
    "reads no handle from %s, which names no publication",
    (input) => {
      expect(parseChannelHandleInput("substack", input)).toEqual({
        handle: "open.substack.com",
        url: input,
      });
    },
  );

  it("keeps a custom domain as the link for a known platform", () => {
    expect(parseChannelHandleInput("substack", "arjancodes.com")).toEqual({
      handle: "arjancodes.com",
      url: "https://arjancodes.com",
    });
    expect(
      parseChannelHandleInput("substack", "https://arjancodes.com/newsletter"),
    ).toEqual({
      handle: "arjancodes.com",
      url: "https://arjancodes.com/newsletter",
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

  it("stores an unrecognized URL for a known platform with the host as handle", () => {
    expect(
      parseChannelHandleInput("youtube", "https://example.com/arjancodes"),
    ).toEqual({
      handle: "example.com",
      url: "https://example.com/arjancodes",
    });
  });

  it("does not misparse a URL for a different known platform", () => {
    expect(
      parseChannelHandleInput("youtube", "https://instagram.com/arjancodes"),
    ).toEqual({
      handle: "instagram.com",
      url: "https://instagram.com/arjancodes",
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

  it("prefers the stored URL for a URL-shaped handle, keeping its path", () => {
    expect(
      resolveChannelUrl("other", "example.com", "https://example.com/blog"),
    ).toBe("https://example.com/blog");
    expect(
      resolveChannelUrl(
        "substack",
        "arjancodes.com",
        "https://arjancodes.com/newsletter",
      ),
    ).toBe("https://arjancodes.com/newsletter");
  });

  it("links a URL-shaped handle directly when nothing is stored", () => {
    expect(resolveChannelUrl("other", "example.com", null)).toBe(
      "https://example.com",
    );
    expect(resolveChannelUrl("substack", "arjancodes.com")).toBe(
      "https://arjancodes.com",
    );
  });

  it("returns null for a plain handle on 'other' with no stored URL", () => {
    expect(resolveChannelUrl("other", "ArjanCodes", null)).toBeNull();
    expect(resolveChannelUrl("other", "ArjanCodes")).toBeNull();
  });
});

describe("resolveChannelUrl with an unsafe stored URL", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.com/file",
    "JAVASCRIPT:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "https://",
  ])("returns no link for %s", (url) => {
    expect(resolveChannelUrl("youtube", "my channel", url)).toBeNull();
    expect(resolveChannelUrl("other", "my channel", url)).toBeNull();
  });

  it("still returns an http or https stored URL", () => {
    expect(resolveChannelUrl("other", "my channel", "http://example.com")).toBe(
      "http://example.com",
    );
    expect(
      resolveChannelUrl("other", "my channel", "https://example.com/a"),
    ).toBe("https://example.com/a");
  });
});

describe("resolveChannelUrl trimming and case", () => {
  it("returns the trimmed stored URL", () => {
    expect(
      resolveChannelUrl("other", "my channel", "  https://example.com/a "),
    ).toBe("https://example.com/a");
  });

  it("accepts an upper case scheme", () => {
    expect(
      resolveChannelUrl("other", "my channel", "HTTPS://EXAMPLE.COM/path"),
    ).toBe("HTTPS://EXAMPLE.COM/path");
  });
});

describe("safeChannelUrl", () => {
  it("keeps http and https, drops everything else", () => {
    expect(safeChannelUrl("https://example.com")).toBe("https://example.com");
    expect(safeChannelUrl("javascript:alert(1)")).toBe("");
    expect(safeChannelUrl(null)).toBe("");
    expect(safeChannelUrl(undefined)).toBe("");
  });
});

describe("channelDisplayHandle", () => {
  it.each([
    ["youtube", "https://www.youtube.com/@priyaraman/videos", "priyaraman"],
    ["instagram", "https://instagram.com/priyaraman/", "priyaraman"],
    ["tiktok", "tiktok.com/@priyaraman?lang=en", "priyaraman"],
    ["twitter", "https://twitter.com/priyaraman", "priyaraman"],
    ["substack", "https://priyaraman.substack.com/p/a-post", "priyaraman"],
    ["linkedin", "https://www.linkedin.com/in/priyaraman/", "priyaraman"],
    ["other", "https://www.priyaraman.dev/blog?page=2", "priyaraman.dev"],
  ] as const)(
    "shows a %s channel URL as its handle",
    (platform, value, shown) => {
      expect(channelDisplayHandle(platform, value)).toBe(shown);
    },
  );

  it("shows the bare domain when a URL holds no handle for the platform", () => {
    expect(
      channelDisplayHandle("youtube", "https://www.priyaraman.dev/videos"),
    ).toBe("priyaraman.dev");
    expect(channelDisplayHandle("linkedin", "https://linkedin.com/feed")).toBe(
      "linkedin.com",
    );
  });

  it("shows a plain handle without its @", () => {
    expect(channelDisplayHandle("youtube", "@priyaraman")).toBe("priyaraman");
    expect(channelDisplayHandle("other", "priyaraman")).toBe("priyaraman");
  });
});

describe("YouTube and LinkedIn named pages", () => {
  it.each([
    ["youtube", "https://youtube.com/c/PriyaRaman", "PriyaRaman"],
    ["youtube", "https://youtube.com/user/priyaraman", "priyaraman"],
    ["linkedin", "https://linkedin.com/company/acme", "acme"],
    ["youtube", "https://youtube.com/channel/UCabc123", "youtube.com"],
  ] as const)(
    "labels %s %s and still links to that page",
    (platform, url, label) => {
      const parsed = parseChannelHandleInput(platform, url);

      expect(parsed).toEqual({ handle: label, url });
      expect(resolveChannelUrl(platform, parsed.handle, parsed.url)).toBe(url);
      expect(channelDisplayHandle(platform, url)).toBe(label);
    },
  );

  it("drops the stored page once the handle changes", () => {
    expect(
      resolveChannelUrl("linkedin", "other", "https://linkedin.com/company/a"),
    ).toBe("https://linkedin.com/in/other");
  });

  it.each([
    ["youtube", "https://m.youtube.com/@priyaraman"],
    ["twitter", "https://mobile.twitter.com/priyaraman"],
  ] as const)("reads a %s handle from %s", (platform, url) => {
    expect(channelDisplayHandle(platform, url)).toBe("priyaraman");
  });

  it.each([
    ["youtube", "https://youtube.com/%E0%A4%A"],
    ["youtube", "https://youtube.com/c/%E0%A4%A"],
    ["linkedin", "https://linkedin.com/in/%E0%A4%A"],
    ["substack", "https://substack.com/%E0%A4%A"],
    ["substack", "https://open.substack.com/pub/%E0%A4%A"],
  ] as const)("does not throw on a broken %s escape in %s", (platform, url) => {
    expect(() => channelDisplayHandle(platform, url)).not.toThrow();
  });
});
