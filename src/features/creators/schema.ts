import { z } from "zod";

export const channelPlatformSchema = z.enum([
  "youtube",
  "instagram",
  "tiktok",
  "twitter",
  "linkedin",
  "substack",
  "other",
]);

// Legacy entry shape used by the existing detail-page settings card. The new
// create flow uses createChannelSchema (with handle/url) which writes to the
// Channel model directly. This stays for the JSON-based platformMetadata
// editor on the detail page until that view is redesigned.
export const platformEntrySchema = z.object({
  platform: channelPlatformSchema,
  followerCount: z.number().int().min(0, "Must be 0 or more"),
});

export type PlatformEntry = z.infer<typeof platformEntrySchema>;

// Channels at create-time: platform + handle required so the row is
// meaningful from day one. URL and follower count are optional metadata.
export const createChannelSchema = z.object({
  platform: channelPlatformSchema,
  handle: z.string().min(1, "Handle is required"),
  url: z.url("Invalid URL").optional().or(z.literal("")),
  followerCount: z.number().int().min(0, "Must be 0 or more").optional(),
});

export type CreateChannelInput = z.infer<typeof createChannelSchema>;

// Slug is generated server-side from `name`. Channels: at least one is
// required so a creator record always represents a reachable creator.
export const createCreatorSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  channels: z
    .array(createChannelSchema)
    .min(1, "At least one channel is required"),
});

export type CreateCreatorInput = z.infer<typeof createCreatorSchema>;

export const creatorProfileSchema = z.object({
  organizationId: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

export type CreatorProfileInput = z.infer<typeof creatorProfileSchema>;
