import { z } from "zod";

export const platformEntrySchema = z.object({
  platform: z.enum([
    "youtube",
    "instagram",
    "tiktok",
    "twitter",
    "linkedin",
    "substack",
    "other",
  ]),
  followerCount: z.number().int().min(0, "Must be 0 or more"),
});

export type PlatformEntry = z.infer<typeof platformEntrySchema>;

export const createCreatorSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  platformMetadata: z.array(platformEntrySchema).optional(),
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
