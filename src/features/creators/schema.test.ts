import { describe, expect, it } from "vitest";
import {
  channelEntrySchema,
  channelPlatformSchema,
  createChannelSchema,
  creatorProfileSchema,
} from "./schema";

describe("channelPlatformSchema", () => {
  it.each([
    "youtube",
    "instagram",
    "tiktok",
    "twitter",
    "linkedin",
    "substack",
    "other",
  ])("accepts %s", (platform) => {
    expect(channelPlatformSchema.safeParse(platform).success).toBe(true);
  });

  it("rejects an unknown platform", () => {
    expect(channelPlatformSchema.safeParse("mastodon").success).toBe(false);
  });
});

describe("channelEntrySchema url escape hatch", () => {
  const base = { platform: "youtube" as const, handle: "arjancodes" };

  it("accepts an omitted url", () => {
    const result = channelEntrySchema.safeParse(base);
    expect(result.success).toBe(true);
    expect(result.data?.url).toBeUndefined();
  });

  it("accepts an empty string url, which a cleared form field submits", () => {
    const result = channelEntrySchema.safeParse({ ...base, url: "" });
    expect(result.success).toBe(true);
    expect(result.data?.url).toBe("");
  });

  it("accepts a valid url", () => {
    expect(
      channelEntrySchema.safeParse({
        ...base,
        url: "https://youtube.com/@arjancodes",
      }).success,
    ).toBe(true);
  });

  it("rejects a non-empty, non-url string", () => {
    expect(
      channelEntrySchema.safeParse({ ...base, url: "youtube.com" }).success,
    ).toBe(false);
  });

  it("requires a non-empty handle", () => {
    const result = channelEntrySchema.safeParse({ ...base, handle: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Handle is required");
  });

  it("rejects a negative or fractional follower count", () => {
    expect(
      channelEntrySchema.safeParse({ ...base, followerCount: -1 }).success,
    ).toBe(false);
    expect(
      channelEntrySchema.safeParse({ ...base, followerCount: 1.5 }).success,
    ).toBe(false);
    expect(
      channelEntrySchema.safeParse({ ...base, followerCount: 0 }).success,
    ).toBe(true);
  });

  it("leaves id optional so new rows can sit alongside existing ones", () => {
    expect(channelEntrySchema.safeParse({ ...base, id: "ch_1" }).data?.id).toBe(
      "ch_1",
    );
    expect(channelEntrySchema.safeParse(base).data?.id).toBeUndefined();
  });
});

describe("createChannelSchema", () => {
  it("strips the id key from the entry shape", () => {
    const result = createChannelSchema.safeParse({
      id: "ch_1",
      platform: "youtube",
      handle: "arjancodes",
    });
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("id");
  });
});

describe("channel entry handle refinement", () => {
  it("rejects a handle containing a slash for a known platform", () => {
    const result = channelEntrySchema.safeParse({
      platform: "substack",
      handle: "https://open.substack.com/pub/arjancodes",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Enter a handle or a URL for this platform",
    );
    expect(result.error?.issues[0]?.path).toEqual(["handle"]);
  });

  it("rejects a handle containing a scheme colon for a known platform", () => {
    expect(
      channelEntrySchema.safeParse({
        platform: "youtube",
        handle: "https:arjancodes",
      }).success,
    ).toBe(false);
  });

  it("allows a url-shaped handle for the 'other' platform", () => {
    expect(
      channelEntrySchema.safeParse({
        platform: "other",
        handle: "example.com/arjan",
      }).success,
    ).toBe(true);
  });

  it("allows a plain handle for a known platform", () => {
    expect(
      channelEntrySchema.safeParse({
        platform: "substack",
        handle: "arjancodes",
      }).success,
    ).toBe(true);
  });

  it("applies the same refinement to createChannelSchema", () => {
    const result = createChannelSchema.safeParse({
      platform: "twitter",
      handle: "https://x.com/arjancodes",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Enter a handle or a URL for this platform",
    );
  });
});

describe("creatorProfileSchema", () => {
  const base = { organizationId: "org_1", name: "Arjan", slug: "arjan" };

  it("accepts empty strings for every social url", () => {
    expect(
      creatorProfileSchema.safeParse({
        ...base,
        linkedin: "",
        youtube: "",
        substack: "",
      }).success,
    ).toBe(true);
  });

  it("rejects a malformed social url", () => {
    expect(
      creatorProfileSchema.safeParse({ ...base, youtube: "youtube.com" })
        .success,
    ).toBe(false);
  });
});

describe("web link schemes", () => {
  const unsafe = [
    "javascript:alert(1)",
    "data:text/html,hi",
    "JAVASCRIPT:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
  ];

  it.each(unsafe)("channelEntrySchema rejects url %s", (url) => {
    const result = channelEntrySchema.safeParse({
      platform: "youtube",
      handle: "my channel",
      url,
    });
    expect(result.success).toBe(false);
  });

  it.each(["https://example.com/a", "http://example.com"])(
    "channelEntrySchema accepts url %s",
    (url) => {
      const result = channelEntrySchema.safeParse({
        platform: "other",
        handle: "my channel",
        url,
      });
      expect(result.success).toBe(true);
    },
  );

  it.each(["linkedin", "youtube", "substack"] as const)(
    "creatorProfileSchema rejects an unsafe %s link",
    (field) => {
      for (const url of unsafe) {
        const result = creatorProfileSchema.safeParse({
          organizationId: "org",
          name: "Arjan",
          slug: "arjan",
          [field]: url,
        });
        expect(result.success).toBe(false);
      }
    },
  );

  it("creatorProfileSchema accepts https links", () => {
    const result = creatorProfileSchema.safeParse({
      organizationId: "org",
      name: "Arjan",
      slug: "arjan",
      linkedin: "https://linkedin.com/in/arjan",
    });
    expect(result.success).toBe(true);
  });
});
