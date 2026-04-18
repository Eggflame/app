import { z } from "zod";

export const channelPlatformSchema = z.enum([
  "linkedin",
  "youtube",
  "substack",
  "instagram",
  "tiktok",
  "twitter",
  "other",
]);

export type ChannelPlatform = z.infer<typeof channelPlatformSchema>;

export const createChannelSchema = z.object({
  creatorId: z.string().min(1, "Creator is required"),
  platform: channelPlatformSchema,
  handle: z.string().min(1, "Handle is required"),
  url: z.url("Invalid URL").optional().or(z.literal("")),
  followerCount: z.number().int().min(0).optional(),
});

export type CreateChannelInput = z.infer<typeof createChannelSchema>;

export const updateChannelSchema = z.object({
  id: z.string().min(1),
  platform: channelPlatformSchema.optional(),
  handle: z.string().min(1).optional(),
  url: z.url().optional().or(z.literal("")),
  followerCount: z.number().int().min(0).optional(),
});

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

export const deleteChannelSchema = z.object({
  id: z.string().min(1),
});

export type DeleteChannelInput = z.infer<typeof deleteChannelSchema>;
