import { z } from "zod";
import { addressSchema } from "@/features/brands/schemas";

// --- organization schemas ---

export const organizationMetadataSchema = z
  .object({
    website: z.string().optional(),
    linkedin: z.string().optional(),
    youtube: z.string().optional(),
    substack: z.string().optional(),
  })
  .passthrough();

export const organizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.enum(["brand", "creator"]),
  createdAt: z.date(),
  metadata: organizationMetadataSchema.optional(),
});

export type Organization = z.infer<typeof organizationSchema>;

const baseOrganizationSchema = z.object({
  organizationId: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

export const brandSchema = baseOrganizationSchema.extend({
  type: z.literal("brand"),
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

export const creatorSchema = baseOrganizationSchema.extend({
  type: z.literal("creator"),
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

export const updateOrganizationProfileSchema = z.discriminatedUnion("type", [
  brandSchema,
  creatorSchema,
]);

export type UpdateOrganizationProfileInput = z.infer<
  typeof updateOrganizationProfileSchema
>;

// --- admin schemas ---

export const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const createBrandSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  billingAddress: addressSchema.optional(),
  taxId: z.string().min(1, "Tax ID is required").optional(),
  paymentTerms: z
    .number()
    .int()
    .min(1, "Must be at least 1 day")
    .max(365, "Must be at most 365 days"),
});

export type CreateBrandInput = z.infer<typeof createBrandSchema>;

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

export const createCreatorSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  platformMetadata: z.array(platformEntrySchema).optional(),
});

export type CreateCreatorInput = z.infer<typeof createCreatorSchema>;
export type PlatformEntry = z.infer<typeof platformEntrySchema>;
