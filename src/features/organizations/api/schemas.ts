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
  createdAt: z.coerce.date().openapi({
    description: "Organization creation date",
    example: new Date(),
  }),
  metadata: z.string().nullable().openapi({
    description: "Organization metadata",
    example: null,
  }),
});
