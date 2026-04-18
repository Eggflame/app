import { z } from "zod";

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

export const brandProfileUnionSchema = baseOrganizationSchema.extend({
  type: z.literal("brand"),
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

export const creatorProfileUnionSchema = baseOrganizationSchema.extend({
  type: z.literal("creator"),
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

export const updateOrganizationProfileSchema = z.discriminatedUnion("type", [
  brandProfileUnionSchema,
  creatorProfileUnionSchema,
]);

export type UpdateOrganizationProfileInput = z.infer<
  typeof updateOrganizationProfileSchema
>;

export const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
