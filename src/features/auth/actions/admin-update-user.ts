"use server";

import { updateUser } from "@/features/auth/db";
import { updateUserSchema } from "@/features/auth/schema";
import { adminActionClient } from "@/lib/safe-action";

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name } = parsedInput;

    await updateUser(userId, { name });

    return { success: true };
  });
