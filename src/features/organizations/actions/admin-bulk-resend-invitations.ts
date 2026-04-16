"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkResendInvitationsAction = adminActionClient
  .inputSchema(
    z.object({
      emails: z.array(z.string().email()).min(1),
    }),
  )
  .action(async ({ parsedInput }) => {
    const sent: string[] = [];
    const failed: { email: string; reason: string }[] = [];

    for (const email of parsedInput.emails) {
      try {
        await auth.api.signInMagicLink({
          body: {
            email,
            callbackURL: "/set-password",
          },
          headers: await headers(),
        });
        sent.push(email);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Failed to resend invitation";
        failed.push({ email, reason: message });
      }
    }

    logger.info(
      `Bulk resend invitations: ${sent.length} sent, ${failed.length} failed`,
    );

    return { sent, failed };
  });
