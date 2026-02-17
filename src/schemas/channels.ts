import { z } from "zod";

export const getChannelsSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
});

export type ChannelSchemaOptions = z.infer<typeof getChannelsSchema>;

export const createChannelSchema = z.object({
  platform: z.string().min(1, "Platform is required"),
  handle: z.string().min(1, "Handle is required"),
  url: z.string().url().optional(),
});

export type CreateChannelInput = z.infer<typeof createChannelSchema>;

export const updateChannelSchema = z.object({
  platform: z.string().min(1).optional(),
  handle: z.string().min(1).optional(),
  url: z.string().url().nullable().optional(),
});

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;
