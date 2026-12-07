"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { returnValidationErrors } from "next-safe-action";
import { getOrganizationBySlug } from "@/features/admins/db";
import { invitationMagicLinkBody } from "@/features/auth/invitation-link";
import { createCreator } from "@/features/creators/db";
import { addCreatorSchema } from "@/features/creators/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { clampName } from "@/lib/name-length";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

export const adminAddCreatorAction = adminActionClient
  .inputSchema(addCreatorSchema)
  .action(async ({ parsedInput }) => {
    const { email } = parsedInput;
    const requestHeaders = await headers();

    let userId: string;
    try {
      const created = await auth.api.createUser({
        body: { email, name: email, role: "user" },
        headers: requestHeaders,
      });
      userId = created.user.id;
    } catch (error) {
      if (
        isAPIError(error) &&
        /already exists|duplicate/i.test(error.message ?? "")
      ) {
        return returnValidationErrors(addCreatorSchema, {
          email: { _errors: ["An account with this email already exists."] },
        });
      }
      throw error;
    }

    const slug = await resolveUniqueSlug(
      email,
      async (candidate) => !!(await getOrganizationBySlug(candidate)),
    );
    const organization = await auth.api.createOrganization({
      body: { name: clampName(email), slug, userId },
    });
    if (!organization) {
      throw new ActionError("Failed to create organization");
    }

    await createCreator({ organizationId: organization.id });

    await auth.api.signInMagicLink({
      body: invitationMagicLinkBody(email),
      headers: requestHeaders,
    });

    logger.info(`Creator invited (${organization.id})`);

    redirect(`/admin/creators/${organization.id}`);
  });
