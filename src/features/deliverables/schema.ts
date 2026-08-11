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

export const trackedLinkDestinationSchema = deliverableIdSchema.extend({
  destinationUrl: z.url({
    protocol: /^https?$/,
    error: "Enter a valid http(s) destination URL",
  }),
});

export type TrackedLinkDestinationInput = z.infer<
  typeof trackedLinkDestinationSchema
>;

export const trackedLinkExpirySchema = deliverableIdSchema.extend({
  expiresAt: z.date().nullable(),
});

export type TrackedLinkExpiryInput = z.infer<typeof trackedLinkExpirySchema>;

export const markDeliverablePublishedSchema = deliverableIdSchema.extend({
  publishedUrl: z.url({ protocol: /^https?$/, error: "Enter a valid URL" }),
  channelId: z.string().min(1).optional(),
});

export type MarkDeliverablePublishedInput = z.infer<
  typeof markDeliverablePublishedSchema
>;

export const bulkDeliverableIdsSchema = z.object({
  deliverableIds: z.array(z.string().min(1)).min(1).max(200),
});

export type BulkDeliverableIdsInput = z.infer<typeof bulkDeliverableIdsSchema>;
