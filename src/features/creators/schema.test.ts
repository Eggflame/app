import { describe, expect, it } from "vitest";
import {
  channelEntrySchema,
  channelPlatformSchema,
  createChannelSchema,
  createCreatorSchema,
  creatorProfileSchema,
} from "./schema";
import { STRIPE_CONNECT_COUNTRY_CODES } from "./stripe-supported-countries";

const validCreator = {
  name: "Arjan",
  ownerEmail: "arjan@example.com",
  ownerName: "Arjan Codes",
  country: "NL",
  channels: [{ platform: "youtube" as const, handle: "arjancodes" }],
};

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

describe("createCreatorSchema country", () => {
  it("accepts a Stripe Connect supported country", () => {
    expect(createCreatorSchema.safeParse(validCreator).success).toBe(true);
    expect(STRIPE_CONNECT_COUNTRY_CODES).toContain("NL");
  });

  it("rejects a country Stripe Connect does not support", () => {
    const result = createCreatorSchema.safeParse({
      ...validCreator,
      country: "IN",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Select a supported country");
    expect(STRIPE_CONNECT_COUNTRY_CODES).not.toContain("IN");
  });

  it("rejects a lowercase country code", () => {
    expect(
      createCreatorSchema.safeParse({ ...validCreator, country: "nl" }).success,
    ).toBe(false);
  });
});

describe("createCreatorSchema channels", () => {
  it("requires at least one channel", () => {
    const result = createCreatorSchema.safeParse({
      ...validCreator,
      channels: [],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "At least one channel is required",
    );
  });

  it("accepts several channels", () => {
    expect(
      createCreatorSchema.safeParse({
        ...validCreator,
        channels: [
          { platform: "youtube", handle: "arjancodes" },
          { platform: "substack", handle: "arjancodes", followerCount: 1200 },
        ],
      }).success,
    ).toBe(true);
  });

  it("propagates channel errors with an indexed path", () => {
    const result = createCreatorSchema.safeParse({
      ...validCreator,
      channels: [{ platform: "youtube", handle: "" }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["channels", 0, "handle"]);
  });

  it("rejects a one-character name", () => {
    expect(
      createCreatorSchema.safeParse({ ...validCreator, name: "A" }).success,
    ).toBe(false);
  });
});

describe("createCreatorSchema internalNotes", () => {
  it("leaves internalNotes optional", () => {
    const result = createCreatorSchema.safeParse(validCreator);
    expect(result.success).toBe(true);
    expect(result.data?.internalNotes).toBeUndefined();
  });

  it("accepts internalNotes when provided", () => {
    const result = createCreatorSchema.safeParse({
      ...validCreator,
      internalNotes: "Slow to respond to emails",
    });
    expect(result.success).toBe(true);
    expect(result.data?.internalNotes).toBe("Slow to respond to emails");
  });

  it("rejects internalNotes over 50,000 characters", () => {
    const result = createCreatorSchema.safeParse({
      ...validCreator,
      internalNotes: "a".repeat(50_001),
    });
    expect(result.success).toBe(false);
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
