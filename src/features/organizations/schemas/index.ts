import { z } from "zod";

export const organizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.enum(["brand", "creator"]),
  createdAt: z.date(),
  metadata: z.any().optional(),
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
