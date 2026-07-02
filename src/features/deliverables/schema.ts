import { z } from "zod";

export const deliverableIdSchema = z.object({
  deliverableId: z.string().min(1, "Deliverable is required"),
});

export const editDeliverableBriefSchema = deliverableIdSchema.extend({
  description: z.string(),
});

export type EditDeliverableBriefInput = z.infer<
  typeof editDeliverableBriefSchema
>;

export const bulkDeliverableIdsSchema = z.object({
  deliverableIds: z.array(z.string().min(1)).min(1).max(200),
});

export type BulkDeliverableIdsInput = z.infer<typeof bulkDeliverableIdsSchema>;
