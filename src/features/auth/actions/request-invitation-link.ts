"use server";

import { headers } from "next/headers";
import { getUserByEmail } from "@/features/auth/db";
import { invitationMagicLinkBody } from "@/features/auth/invitation-link";
import { resendInvitationSchema } from "@/features/auth/schema";
import { auth } from "@/lib/auth";
import { hasPassword } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { ActionError, actionClient } from "@/lib/safe-action";

export const requestInvitationLinkAction = actionClient
  .inputSchema(resendInvitationSchema)
  .action(async ({ parsedInput }) => {
    const email = parsedInput.email.toLowerCase();

    const { allowed } = await rateLimit(`invitation-link:${email}`, {
      limit: 3,
      windowMs: 60_000,
    });
    if (!allowed) {
      throw new ActionError("Too many requests. Please try again in a moment.");
    }

    const user = await getUserByEmail(email);
    if (!user || (await hasPassword(user.id))) {
      return { success: true };
    }

    await auth.api.signInMagicLink({
      body: invitationMagicLinkBody(email),
      headers: await headers(),
    });

    logger.info(`Invitation link requested by user ${user.id}`);

    return { success: true };
  });
