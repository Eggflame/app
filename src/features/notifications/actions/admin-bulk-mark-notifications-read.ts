"use server";

import { bulkMarkAdminNotificationsRead } from "@/features/notifications/db";
import { bulkNotificationIdsSchema } from "@/features/notifications/schema";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkMarkNotificationsReadAction = adminActionClient
  .inputSchema(bulkNotificationIdsSchema)
  .action(async ({ parsedInput, ctx }) => {
    await bulkMarkAdminNotificationsRead(ctx.user.id, parsedInput.ids);
    return { ok: true as const, count: parsedInput.ids.length };
  });
