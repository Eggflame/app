import { z } from "zod";

// --- deliverable schemas ---

export const getDeliverablesSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
});

export type DeliverableSchemaOptions = z.infer<typeof getDeliverablesSchema>;

export const createDeliverableSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  status: z.enum(["pending", "draft", "submitted", "revision", "approved", "published"]).optional(),
  dueDate: z.coerce.date().optional(),
  amount: z.number().optional(),
  campaignId: z.string().min(1, "Campaign ID is required"),
  channelId: z.string().optional(),
});

export type CreateDeliverableInput = z.infer<typeof createDeliverableSchema>;

export const updateDeliverableSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(["pending", "draft", "submitted", "revision", "approved", "published"]).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  amount: z.number().nullable().optional(),
  campaignId: z.string().optional(),
  channelId: z.string().nullable().optional(),
});

export type UpdateDeliverableInput = z.infer<typeof updateDeliverableSchema>;
