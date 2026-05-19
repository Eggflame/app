"use server";

import { markAdminNotificationRead } from "@/features/notifications/db";
import { markNotificationReadSchema } from "@/features/notifications/schema";
import { adminActionClient } from "@/lib/safe-action";

export const adminMarkNotificationReadAction = adminActionClient
  .inputSchema(markNotificationReadSchema)
  .action(async ({ parsedInput, ctx }) => {
    await markAdminNotificationRead(ctx.user.id, parsedInput.id);
    return { ok: true as const };
  });
