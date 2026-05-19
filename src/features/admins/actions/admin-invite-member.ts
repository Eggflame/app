"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const inviteMemberSchema = z.object({
  organizationId: z.string(),
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(["member", "owner"]),
  userRole: z.enum(["user", "admin"]).default("user"),
  sendInvite: z.boolean().default(true),
});

export const adminInviteMemberAction = adminActionClient
  .inputSchema(inviteMemberSchema)
  .action(async ({ parsedInput }) => {
    try {
      const result = await auth.api.createUser({
        body: {
          email: parsedInput.email,
          name: parsedInput.name,
          role: parsedInput.userRole,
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

      if (parsedInput.sendInvite) {
        await auth.api.signInMagicLink({
          body: {
            email: parsedInput.email,
            callbackURL: "/set-password",
          },
          headers: await headers(),
        });
      }

      return { success: true };
    } catch (error: unknown) {
      if (error instanceof ActionError) throw error;
      const message =
        error instanceof Error ? error.message : "Failed to invite member";
      throw new ActionError(message);
    }
  });
