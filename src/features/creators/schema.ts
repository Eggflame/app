import { z } from "zod";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";

const httpUrl = (error: string) => z.url({ protocol: /^https?$/, error });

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
  url: httpUrl("Invalid URL").optional().or(z.literal("")),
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

export const addCreatorSchema = z.object({
  email: z.email("Enter a valid email address"),
});

export type AddCreatorInput = z.infer<typeof addCreatorSchema>;

export const updateCreatorSettingsSchema = z.object({
  organizationId: z.string(),
  payoutMode: z.enum(["auto", "manual"]),
});

export type UpdateCreatorSettingsInput = z.infer<
  typeof updateCreatorSettingsSchema
>;

export const creatorProfileSchema = z.object({
  organizationId: z.string(),
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  linkedin: httpUrl("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: httpUrl("Invalid YouTube URL").optional().or(z.literal("")),
  substack: httpUrl("Invalid Substack URL").optional().or(z.literal("")),
});

export type CreatorProfileInput = z.infer<typeof creatorProfileSchema>;
