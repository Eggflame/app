import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";
import { channelObjectSchema } from "@/features/channels/schemas";
import { organizationResponseSchema } from "@/features/organizations/schemas";

// Inline campaign summary for expanded deliverable relations
// (Prisma returns raw Campaign scalars without further expansion)
const campaignSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  brief: z.string().nullable(),
  budget: z.number().nullable(),
  startDate: z.coerce.date().nullable(),
  endDate: z.coerce.date().nullable(),
  status: z.string(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  brandId: z.string(),
  creatorId: z.string().nullable(),
});

// Reusable single deliverable object schema
export const deliverableObjectSchema = z.object({
  id: z.string().openapi({
    description: "Deliverable ID",
    example: new ObjectId(),
  }),
  title: z.string().openapi({
    description: "Deliverable title",
    example: "LinkedIn Post",
  }),
  description: z.string().nullable().openapi({
    description: "Deliverable description",
    example: "Write a LinkedIn post about the campaign",
  }),
  status: z.string().openapi({
    description: "Deliverable status",
    example: "pending",
  }),
  dueDate: z.coerce.date().nullable().openapi({
    description: "Deliverable due date",
    example: new Date(),
  }),
  amount: z.number().nullable().openapi({
    description: "Deliverable payment amount",
    example: 500,
  }),
  createdAt: z.coerce.date().openapi({
    description: "Deliverable creation date",
    example: new Date(),
  }),
  updatedAt: z.coerce.date().openapi({
    description: "Deliverable last updated date",
    example: new Date(),
  }),
  campaign: z.union([z.string(), campaignSummarySchema]).openapi({
    description: "Campaign ID or expanded object",
    example: new ObjectId(),
  }),
  creator: z.union([z.string(), organizationResponseSchema]).openapi({
    description: "Creator ID or expanded object",
    example: new ObjectId(),
  }),
  channel: z.union([z.string(), channelObjectSchema]).nullable().openapi({
    description: "Channel ID or expanded object",
    example: new ObjectId(),
  }),
});

// Array response (list endpoint)
export const deliverableResponseSchema = z.array(deliverableObjectSchema);

// Single deliverable response (get/create/update endpoints)
export const singleDeliverableResponseSchema = deliverableObjectSchema;

// Request body schemas for OpenAPI docs
export const createDeliverableBodySchema = z
  .object({
    title: z.string().min(1).openapi({
      description: "Deliverable title",
      example: "LinkedIn Post",
    }),
    description: z.string().optional().openapi({
      description: "Deliverable description",
      example: "Write a LinkedIn post about the campaign",
    }),
    status: z
      .enum(["pending", "draft", "submitted", "revision", "approved", "published"])
      .optional()
      .openapi({
        description: "Deliverable status",
        example: "pending",
      }),
    dueDate: z.coerce.date().optional().openapi({
      description: "Deliverable due date (ISO 8601)",
      example: "2026-04-01T00:00:00.000Z",
    }),
    amount: z.number().optional().openapi({
      description: "Deliverable payment amount",
      example: 500,
    }),
    campaignId: z.string().min(1).openapi({
      description: "Campaign ID",
      example: new ObjectId(),
    }),
    channelId: z.string().optional().openapi({
      description: "Channel ID",
      example: new ObjectId(),
    }),
  })
  .openapi("CreateDeliverableBody");

export const updateDeliverableBodySchema = z
  .object({
    title: z.string().min(1).optional().openapi({
      description: "Deliverable title",
      example: "Updated LinkedIn Post",
    }),
    description: z.string().nullable().optional().openapi({
      description: "Deliverable description",
      example: "Updated description",
    }),
    status: z
      .enum(["pending", "draft", "submitted", "revision", "approved", "published"])
      .optional()
      .openapi({
        description: "Deliverable status",
        example: "submitted",
      }),
    dueDate: z.coerce.date().nullable().optional().openapi({
      description: "Deliverable due date (ISO 8601)",
      example: "2026-04-01T00:00:00.000Z",
    }),
    amount: z.number().nullable().optional().openapi({
      description: "Deliverable payment amount",
      example: 750,
    }),
    campaignId: z.string().optional().openapi({
      description: "Campaign ID",
      example: new ObjectId(),
    }),
    channelId: z.string().nullable().optional().openapi({
      description: "Channel ID",
      example: new ObjectId(),
    }),
  })
  .openapi("UpdateDeliverableBody");
