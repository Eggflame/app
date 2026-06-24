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
