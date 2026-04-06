"use server";

import { headers } from "next/headers";
import { updateUser } from "@/features/auth/db";
import { updateUserSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/safe-action";

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name, role } = parsedInput;

    await updateUser(userId, { name });

    await auth.api.setRole({
      body: { userId, role },
      headers: await headers(),
    });

    return { success: true };
  });
