import { afterEach, describe, expect, it, vi } from "vitest";

import {
  generateTrackedLinkSlug,
  isReservedSlug,
  RESERVED_SLUGS,
  TRACKED_LINK_ALPHABET,
  TRACKED_LINK_SLUG_LENGTH,
  trackedLinkUrl,
} from "@/features/deliverables/tracked-link";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("TRACKED_LINK_ALPHABET", () => {
  it("is lowercase alphanumerics with every vowel removed", () => {
    expect(TRACKED_LINK_ALPHABET).toBe("0123456789bcdfghjklmnpqrstvwxyz");
    expect(TRACKED_LINK_ALPHABET).toHaveLength(31);
    expect(TRACKED_LINK_ALPHABET).not.toMatch(/[aeiou]/);
    expect(new Set(TRACKED_LINK_ALPHABET).size).toBe(
      TRACKED_LINK_ALPHABET.length,
    );
  });
});

describe("generateTrackedLinkSlug", () => {
  it("emits 8-character slugs drawn only from the alphabet", () => {
    const pattern = new RegExp(
      `^[${TRACKED_LINK_ALPHABET}]{${TRACKED_LINK_SLUG_LENGTH}}$`,
    );

    for (let i = 0; i < 500; i += 1) {
      const slug = generateTrackedLinkSlug();
      expect(slug).toHaveLength(TRACKED_LINK_SLUG_LENGTH);
      expect(slug).toMatch(pattern);
    }
  });

  it("does not repeat itself across calls", () => {
    const slugs = new Set(
      Array.from({ length: 200 }, () => generateTrackedLinkSlug()),
    );

    expect(slugs.size).toBe(200);
  });

  it("never emits a reserved slug", () => {
    for (let i = 0; i < 500; i += 1) {
      expect(isReservedSlug(generateTrackedLinkSlug())).toBe(false);
    }
  });
});

describe("isReservedSlug", () => {
  it.each(["health", "favicon.ico", "robots.txt"])(
    "reserves %s",
    (reserved) => {
      expect(isReservedSlug(reserved)).toBe(true);
      expect(RESERVED_SLUGS.has(reserved)).toBe(true);
    },
  );

  it("leaves ordinary slugs alone", () => {
    expect(isReservedSlug("bcdf1234")).toBe(false);
  });
});

describe("trackedLinkUrl", () => {
  it("builds the URL from the configured base", () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "https://go.eggflame.com");

    expect(trackedLinkUrl("bcdf1234")).toBe("https://go.eggflame.com/bcdf1234");
  });

  it("tolerates a trailing slash on the base", () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "http://localhost:3000/");

    expect(trackedLinkUrl("bcdf1234")).toBe("http://localhost:3000/bcdf1234");
  });

  it("throws when the base is not configured", () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "");

    expect(() => trackedLinkUrl("bcdf1234")).toThrow(
      "SHORT_LINK_BASE_URL is not configured",
    );
  });
});
