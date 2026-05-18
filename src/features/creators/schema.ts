import { z } from "zod";
import { STRIPE_CONNECT_COUNTRY_CODES } from "./stripe-supported-countries";

export const channelPlatformSchema = z.enum([
  "youtube",
  "instagram",
  "tiktok",
  "twitter",
  "linkedin",
  "substack",
  "other",
]);

// Legacy JSON-blob shape retained only for the Creator.platformMetadata field
// (read by a few payout helpers). All editing now flows through the Channel
// model via channelEntrySchema below.
export const platformEntrySchema = z.object({
  platform: channelPlatformSchema,
  followerCount: z.number().int().min(0, "Must be 0 or more"),
});

export type PlatformEntry = z.infer<typeof platformEntrySchema>;

// Editing an existing creator's channels — same shape as createChannelSchema
// but `id` is optional so new rows can be added inline.
export const channelEntrySchema = z.object({
  id: z.string().optional(),
  platform: channelPlatformSchema,
  handle: z.string().min(1, "Handle is required"),
  url: z.url("Invalid URL").optional().or(z.literal("")),
  followerCount: z.number().int().min(0, "Must be 0 or more").optional(),
});

export type ChannelEntry = z.infer<typeof channelEntrySchema>;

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
  country: z.enum(STRIPE_CONNECT_COUNTRY_CODES, {
    error: "Select a supported country",
  }),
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
