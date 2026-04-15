"use server";

import { headers } from "next/headers";
import { resendInvitationSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const resendInvitationAction = adminActionClient
  .inputSchema(resendInvitationSchema)
  .action(async ({ parsedInput }) => {
    const { email } = parsedInput;

    try {
      await auth.api.signInMagicLink({
        body: {
          email,
          callbackURL: "/set-password",
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while resending invitation",
      );
    }

    logger.info(`Invitation resent to ${email}`);

    return {
      success: true,
    };
  });
