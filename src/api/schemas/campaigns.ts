import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";
import { brandSchema, creatorSchema } from "@/schemas/organizations";

export const campaignResponseSchema = z.array(
  z.object({
    id: z.string().openapi({
      description: "Campaign ID",
      example: new ObjectId(),
    }),
    name: z.string().openapi({
      description: "Campaign name",
      example: "Campaign name",
    }),
    brief: z.string().openapi({
      description: "Campaign brief",
      example: "Campaign brief",
    }),
    budget: z.number().openapi({
      description: "Campaign budget",
      example: 100,
    }),
    startDate: z.date().openapi({
      description: "Campaign start date",
      example: new Date(),
    }),
    endDate: z.date().openapi({
      description: "Campaign end date",
      example: new Date(),
    }),
    status: z.string().openapi({
      description: "Campaign status",
      example: "draft",
    }),
    brand: z.union([z.string(), brandSchema]).openapi({
      description: "Brand ID or expanded object",
      example: new ObjectId(),
    }),
    creator: z.union([z.string(), creatorSchema]).openapi({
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
  }),
);
