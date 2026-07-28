import { describe, expect, it } from "vitest";
import { buildChannelUrl } from "./channel-url";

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
});
