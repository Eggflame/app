import { z } from "zod";
import { campaignDateSchema } from "@/features/campaigns/schema";
import { webUrlSchema } from "@/lib/web-url";

export const deliverableIdSchema = z.object({
  deliverableId: z.string().min(1, "Deliverable is required"),
});

export const editDeliverableBriefSchema = deliverableIdSchema.extend({
  description: z.string(),
  deadline: campaignDateSchema.nullable().optional(),
});

export type EditDeliverableBriefInput = z.infer<
  typeof editDeliverableBriefSchema
>;

export const trackedLinkDestinationSchema = deliverableIdSchema.extend({
  destinationUrl: webUrlSchema("Enter a valid destination URL"),
});

export type TrackedLinkDestinationInput = z.infer<
  typeof trackedLinkDestinationSchema
>;

export const markDeliverablePublishedSchema = deliverableIdSchema.extend({
  publishedUrl: webUrlSchema("Enter a valid post URL"),
  channelId: z.string().min(1).optional(),
});

export type MarkDeliverablePublishedInput = z.infer<
  typeof markDeliverablePublishedSchema
>;

export const bulkDeliverableIdsSchema = z.object({
  deliverableIds: z.array(z.string().min(1)).min(1).max(200),
});

export type BulkDeliverableIdsInput = z.infer<typeof bulkDeliverableIdsSchema>;
