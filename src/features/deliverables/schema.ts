import { z } from "zod";
import { campaignDateSchema } from "@/features/campaigns/schema";
import { webUrlSchema } from "@/lib/web-url";

export const deliverableIdSchema = z.object({
  deliverableId: z.string().min(1, "Deliverable is required"),
});

export const unapproveDeliverableSchema = deliverableIdSchema.extend({
  approvedAt: z.date().optional(),
});

export const editDeliverableBriefSchema = deliverableIdSchema.extend({
  description: z.string(),
  deadline: campaignDateSchema.nullable().optional(),
});

export const trackedLinkDestinationSchema = deliverableIdSchema.extend({
  destinationUrl: webUrlSchema("Enter a valid destination URL"),
});

export const markDeliverablePublishedSchema = deliverableIdSchema.extend({
  publishedUrl: webUrlSchema("Enter a valid post URL"),
  channelId: z.string().min(1).optional(),
});

export const bulkDeliverableIdsSchema = z.object({
  deliverableIds: z.array(z.string().min(1)).min(1).max(200),
});
