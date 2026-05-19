import { z } from "zod";

export const notificationTypeSchema = z.enum([
  "invoice_paid",
  "invoice_past_due",
  "transfer_failed",
  "creator_verified",
  "self_billing_failed",
  "generic",
]);

export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const emitNotificationSchema = z.object({
  userId: z.string().min(1),
  type: notificationTypeSchema,
  title: z.string().min(1),
  body: z.string().optional(),
  entity: z.string().optional(),
  entityId: z.string().optional(),
});

export type EmitNotificationInput = z.infer<typeof emitNotificationSchema>;

export const markNotificationReadSchema = z.object({
  id: z.string().min(1),
});

export type MarkNotificationReadInput = z.infer<
  typeof markNotificationReadSchema
>;

export const bulkNotificationIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

export type BulkNotificationIdsInput = z.infer<
  typeof bulkNotificationIdsSchema
>;
