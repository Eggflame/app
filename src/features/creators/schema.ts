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

// Legacy JSON-blob shape kept only for Creator.platformMetadata (read by a few
// payout helpers). All editing now flows through the Channel model via
// channelEntrySchema below.
export const platformEntrySchema = z.object({
  platform: channelPlatformSchema,
  followerCount: z.number().int().min(0, "Must be 0 or more"),
});

export type PlatformEntry = z.infer<typeof platformEntrySchema>;

// `id` is optional so new rows can be added inline alongside existing ones.
const channelEntryObjectSchema = z.object({
  id: z.string().optional(),
  platform: channelPlatformSchema,
  handle: z.string().min(1, "Handle is required"),
  url: z.url("Invalid URL").optional().or(z.literal("")),
  followerCount: z.number().int().min(0, "Must be 0 or more").optional(),
});

// A handle for a known platform can never be a raw, unrecognized URL: parsing
// (see channel-url.ts) already turns a recognizable channel URL into a bare
// handle on blur, so a slash or scheme colon surviving here means the pasted
// value didn't match any known platform.
function isHandleShapedCorrectly(entry: {
  platform: z.infer<typeof channelPlatformSchema>;
  handle: string;
}): boolean {
  return entry.platform === "other" || !/[/:]/.test(entry.handle);
}

const handleRefinement: { message: string; path: [string] } = {
  message: "Enter a handle or a URL for this platform",
  path: ["handle"],
};

export const channelEntrySchema = channelEntryObjectSchema.refine(
  isHandleShapedCorrectly,
  handleRefinement,
);

export type ChannelEntry = z.infer<typeof channelEntrySchema>;

// Same shape as a channel entry, minus the `id` that only existing rows carry.
export const createChannelSchema = channelEntryObjectSchema
  .omit({ id: true })
  .refine(isHandleShapedCorrectly, handleRefinement);

export type CreateChannelInput = z.infer<typeof createChannelSchema>;

// Slug is generated server-side from `name`. At least one channel is required
// so a creator record always represents a reachable creator.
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
  internalNotes: z.string().max(50_000).optional(),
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
