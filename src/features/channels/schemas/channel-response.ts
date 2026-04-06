import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";

// Reusable single channel object schema
export const channelObjectSchema = z.object({
  id: z.string().openapi({
    description: "Channel ID",
    example: new ObjectId(),
  }),
  platform: z.string().openapi({
    description: "Platform name",
    example: "linkedin",
  }),
  handle: z.string().nullable().openapi({
    description: "Channel handle",
    example: "johndoe",
  }),
  url: z.string().nullable().openapi({
    description: "Channel URL",
    example: "https://linkedin.com/in/johndoe",
  }),
  organizationId: z.string().openapi({
    description: "Organization ID",
    example: new ObjectId(),
  }),
  createdAt: z.coerce.date().openapi({
    description: "Channel creation date",
    example: new Date(),
  }),
  updatedAt: z.coerce.date().openapi({
    description: "Channel last updated date",
    example: new Date(),
  }),
});

// Array response (list endpoint)
export const channelResponseSchema = z.array(channelObjectSchema);

// Single channel response (get/create/update endpoints)
export const singleChannelResponseSchema = channelObjectSchema;

// Request body schemas for OpenAPI docs
export const createChannelBodySchema = z
  .object({
    platform: z.string().min(1).openapi({
      description: "Platform name (e.g., linkedin, youtube, substack)",
      example: "linkedin",
    }),
    handle: z.string().min(1).openapi({
      description: "Channel handle or username",
      example: "johndoe",
    }),
    url: z.url().optional().openapi({
      description: "Channel URL",
      example: "https://linkedin.com/in/johndoe",
    }),
  })
  .openapi("CreateChannelBody");

export const updateChannelBodySchema = z
  .object({
    platform: z.string().min(1).optional().openapi({
      description: "Platform name",
      example: "youtube",
    }),
    handle: z.string().min(1).optional().openapi({
      description: "Channel handle or username",
      example: "updated_handle",
    }),
    url: z.url().nullable().optional().openapi({
      description: "Channel URL",
      example: "https://youtube.com/@updated_handle",
    }),
  })
  .openapi("UpdateChannelBody");
