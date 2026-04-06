import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";

// Shared organization schema for API responses (expanded relations)
export const organizationResponseSchema = z.object({
  id: z.string().openapi({
    description: "Organization ID",
    example: new ObjectId(),
  }),
  name: z.string().openapi({
    description: "Organization name",
    example: "Acme Corp",
  }),
  slug: z.string().openapi({
    description: "Organization slug",
    example: "acme-corp",
  }),
  logo: z.string().nullable().openapi({
    description: "Organization logo URL",
    example: null,
  }),
  type: z.enum(["brand", "creator"]).openapi({
    description: "Organization type",
    example: "brand",
  }),
  onboardingComplete: z.boolean().nullable().openapi({
    description: "Whether onboarding is complete",
    example: true,
  }),
  approvalStatus: z.string().nullable().openapi({
    description: "Approval status",
    example: "approved",
  }),
  createdAt: z.coerce.date().openapi({
    description: "Organization creation date",
    example: new Date(),
  }),
  metadata: z.string().nullable().openapi({
    description: "Organization metadata",
    example: null,
  }),
});

// Array response (list endpoint)
export const organizationListResponseSchema = z.array(
  organizationResponseSchema,
);

// Single organization response
export const singleOrganizationResponseSchema = organizationResponseSchema;

// Request body schemas for OpenAPI docs
export const createOrganizationBodySchema = z
  .object({
    name: z.string().min(2).openapi({
      description: "Organization name",
      example: "Acme Corp",
    }),
    slug: z.string().min(2).openapi({
      description: "Organization slug",
      example: "acme-corp",
    }),
    type: z.enum(["brand", "creator"]).openapi({
      description: "Organization type",
      example: "brand",
    }),
  })
  .openapi("CreateOrganizationBody");

export const updateOrganizationBodySchema = z
  .object({
    name: z.string().min(2).optional().openapi({
      description: "Organization name",
      example: "Acme Corp Updated",
    }),
    slug: z.string().min(2).optional().openapi({
      description: "Organization slug",
      example: "acme-corp-updated",
    }),
  })
  .openapi("UpdateOrganizationBody");
