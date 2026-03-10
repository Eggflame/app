"use server";

import { z } from "zod";
import { updateUser } from "@/features/auth/db";
import { banUserSchema, updateUserSchema } from "@/features/auth/schemas/admin";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/server-actions";

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name, role } = parsedInput;

    await updateUser(userId, { name });

    await auth.api.setRole({
      body: { userId, role },
      headers: {},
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
