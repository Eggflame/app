"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ActionError, adminActionClient } from "@/lib/server-actions";

const removeMemberSchema = z.object({
  organizationId: z.string(),
  memberId: z.string(),
});

export const adminRemoveMemberAction = adminActionClient
  .inputSchema(removeMemberSchema)
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.removeMember({
        body: {
          organizationId: parsedInput.organizationId,
          memberIdOrEmail: parsedInput.memberId,
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to remove member";
      throw new ActionError(message);
    }

    return { success: true };
  });

const inviteMemberSchema = z.object({
  organizationId: z.string(),
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(["member", "owner"]),
});

export const adminInviteMemberAction = adminActionClient
  .inputSchema(inviteMemberSchema)
  .action(async ({ parsedInput }) => {
    try {
      const result = await auth.api.createUser({
        body: {
          email: parsedInput.email,
          name: parsedInput.name,
          role: "user",
        },
        headers: await headers(),
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      const member = await auth.api.addMember({
        body: {
          userId: result.user.id,
          organizationId: parsedInput.organizationId,
          role: parsedInput.role,
        },
        headers: await headers(),
      });

      if (!member) {
        throw new ActionError("Failed to add member");
      }

      await auth.api.sendVerificationOTP({
        body: {
          email: parsedInput.email,
          type: "sign-in",
        },
        headers: await headers(),
      });

      return { success: true };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to invite member";
      throw new ActionError(message);
    }
  });
