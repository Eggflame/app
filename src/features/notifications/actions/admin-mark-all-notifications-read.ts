"use server";

import { z } from "zod";
import { markAllAdminNotificationsRead } from "@/features/notifications/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminMarkAllNotificationsReadAction = adminActionClient
  .inputSchema(z.object({}))
  .action(async ({ ctx }) => {
    await markAllAdminNotificationsRead(ctx.user.id);
    return { ok: true as const };
  });
