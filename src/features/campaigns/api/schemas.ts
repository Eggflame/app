import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";
import { organizationResponseSchema } from "@/features/organizations/api/schemas";

// Reusable single campaign object schema
export const campaignObjectSchema = z.object({
  id: z.string().openapi({
    description: "Campaign ID",
    example: new ObjectId(),
  }),
  name: z.string().openapi({
    description: "Campaign name",
    example: "Campaign name",
  }),
  brief: z.string().nullable().openapi({
    description: "Campaign brief",
    example: "Campaign brief",
  }),
  budget: z.number().nullable().openapi({
    description: "Campaign budget",
    example: 100,
  }),
  startDate: z.coerce.date().nullable().openapi({
    description: "Campaign start date",
    example: new Date(),
  }),
  endDate: z.coerce.date().nullable().openapi({
    description: "Campaign end date",
    example: new Date(),
  }),
  status: z.string().openapi({
    description: "Campaign status",
    example: "draft",
  }),
  createdAt: z.coerce.date().openapi({
    description: "Campaign creation date",
    example: new Date(),
  }),
  updatedAt: z.coerce.date().openapi({
    description: "Campaign last updated date",
    example: new Date(),
  }),
  brand: z.union([z.string(), organizationResponseSchema]).openapi({
    description: "Brand ID or expanded object",
    example: new ObjectId(),
  }),
  creator: z
    .union([z.string(), organizationResponseSchema])
    .nullable()
    .openapi({
      description: "Creator ID or expanded object",
      example: new ObjectId(),
    }),
  deliverables: z
    .array(z.string())
    .optional()
    .openapi({
      description: "Deliverables",
      example: [new ObjectId()],
    }),
});

// Array response (list endpoint)
export const campaignResponseSchema = z.array(campaignObjectSchema);

// Single campaign response (get/create/update endpoints)
export const singleCampaignResponseSchema = campaignObjectSchema;

// Request body schemas for OpenAPI docs
export const createCampaignBodySchema = z
  .object({
    name: z.string().min(1).openapi({
      description: "Campaign name",
      example: "Summer Campaign 2026",
    }),
    brief: z.string().optional().openapi({
      description: "Campaign brief",
      example: "A brief description of the campaign",
    }),
    budget: z.number().optional().openapi({
      description: "Campaign budget",
      example: 5000,
    }),
    startDate: z.coerce.date().optional().openapi({
      description: "Campaign start date (ISO 8601)",
      example: "2026-03-01T00:00:00.000Z",
    }),
    endDate: z.coerce.date().optional().openapi({
      description: "Campaign end date (ISO 8601)",
      example: "2026-06-01T00:00:00.000Z",
    }),
    status: z.enum(["draft", "active", "completed"]).optional().openapi({
      description: "Campaign status",
      example: "draft",
    }),
    creatorId: z.string().optional().openapi({
      description: "Creator organization ID",
      example: new ObjectId(),
    }),
  })
  .openapi("CreateCampaignBody");

export const updateCampaignBodySchema = z
  .object({
    name: z.string().min(1).optional().openapi({
      description: "Campaign name",
      example: "Updated Campaign Name",
    }),
    brief: z.string().nullable().optional().openapi({
      description: "Campaign brief",
      example: "Updated brief",
    }),
    budget: z.number().nullable().optional().openapi({
      description: "Campaign budget",
      example: 10000,
    }),
    startDate: z.coerce.date().nullable().optional().openapi({
      description: "Campaign start date (ISO 8601)",
      example: "2026-03-01T00:00:00.000Z",
    }),
    endDate: z.coerce.date().nullable().optional().openapi({
      description: "Campaign end date (ISO 8601)",
      example: "2026-06-01T00:00:00.000Z",
    }),
    status: z.enum(["draft", "active", "completed"]).optional().openapi({
      description: "Campaign status",
      example: "active",
    }),
    creatorId: z.string().nullable().optional().openapi({
      description: "Creator organization ID",
      example: new ObjectId(),
    }),
  })
  .openapi("UpdateCampaignBody");
