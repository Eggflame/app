"use server";

import { z } from "zod";
import {
  type AdminNotificationItem,
  getAdminNotificationsForUser,
} from "@/features/notifications/db";
import { adminActionClient } from "@/lib/safe-action";

export type ListAdminNotificationsResult = {
  items: AdminNotificationItem[];
  unreadCount: number;
};

export const adminListNotificationsAction = adminActionClient
  .inputSchema(z.object({}))
  .action(async ({ ctx }): Promise<ListAdminNotificationsResult> => {
    return await getAdminNotificationsForUser(ctx.user.id);
  });
