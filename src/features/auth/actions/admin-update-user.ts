"use server";

import { headers } from "next/headers";
import { returnValidationErrors } from "next-safe-action";
import { renameOwnedOrganizations } from "@/features/admins/db";
import {
  belongsToOrganizationWithPaymentAccount,
  deletePasswordResetTokens,
  getUserByEmail,
  getUserById,
  updateUser,
} from "@/features/auth/db";
import { invitationMagicLinkBody } from "@/features/auth/invitation-link";
import { updateUserSchema } from "@/features/auth/schema";
import { auth } from "@/lib/auth";
import { hasPassword } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";
import { clampName } from "@/lib/name-length";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name } = parsedInput;
    const email = parsedInput.email.toLowerCase();

    const user = await getUserById(userId);
    if (!user) {
      throw new ActionError("User not found");
    }

    if (user.email.toLowerCase() === email) {
      await updateUser(userId, { name });
      return { success: true };
    }

    if (await belongsToOrganizationWithPaymentAccount(userId)) {
      throw new ActionError("Email is locked once a payment account exists");
    }

    if (await getUserByEmail(email)) {
      return returnValidationErrors(updateUserSchema, {
        email: { _errors: ["An account with this email already exists."] },
      });
    }

    await updateUser(userId, {
      name: name === user.email ? email : name,
      email,
    });
    await deletePasswordResetTokens(userId);
    await renameOwnedOrganizations({
      userId,
      fromName: clampName(user.email),
      toName: clampName(email),
    });

    if (!(await hasPassword(userId))) {
      await auth.api.signInMagicLink({
        body: invitationMagicLinkBody(email),
        headers: await headers(),
      });
    }

    logger.info(`User email changed (${userId})`);

    return { success: true };
  });
