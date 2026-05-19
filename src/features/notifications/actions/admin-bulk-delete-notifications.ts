"use server";

import { bulkDeleteAdminNotifications } from "@/features/notifications/db";
import { bulkNotificationIdsSchema } from "@/features/notifications/schema";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkDeleteNotificationsAction = adminActionClient
  .inputSchema(bulkNotificationIdsSchema)
  .action(async ({ parsedInput, ctx }) => {
    await bulkDeleteAdminNotifications(ctx.user.id, parsedInput.ids);
    return { ok: true as const, count: parsedInput.ids.length };
  });
