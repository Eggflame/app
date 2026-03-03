"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { updateUserSchema, banUserSchema } from "@/schemas/admin";
import { ActionError, adminActionClient } from "../client";

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name, role } = parsedInput;

    await db.user.update({
      where: { id: userId },
      data: { name },
    });

    await auth.api.setRole({
      body: { userId, role },
    });

    return { success: true };
  });

export const adminBanUserAction = adminActionClient
  .inputSchema(banUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, banReason, banExpiresIn } = parsedInput;

    await auth.api.banUser({
      body: {
        userId,
        banReason,
        banExpiresIn,
      },
    });

    return { success: true };
  });

export const adminUnbanUserAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.unbanUser({
      body: { userId: parsedInput.userId },
    });

    return { success: true };
  });

export const adminDeleteUserAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.removeUser({
      body: { userId: parsedInput.userId },
    });

    return { success: true };
  });
