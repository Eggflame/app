"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { updateUser } from "@/features/auth/db";
import { updateUserSchema } from "@/features/auth/schema";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/server-actions";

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

export const adminDeleteUserAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.removeUser({
      body: { userId: parsedInput.userId },
      headers: await headers(),
    });

    return { success: true };
  });
