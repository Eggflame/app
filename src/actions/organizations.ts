"use server";

import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { z } from "zod";
import { ActionError, adminActionClient } from "./client";

const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

export const createOrganizationWithOwner = adminActionClient
  .inputSchema(createOrganizationSchema)
  .action(
    async ({ parsedInput: { name, slug, type, ownerEmail, ownerName } }) => {
      const result = await auth.api.createUser({
        body: {
          email: ownerEmail, // required
          password: `temp_${Math.random().toString(36).slice(2)}`,
          name: ownerName, // required
          role: "user",
        },
      });

      if (!result?.user) {
        throw new ActionError("Failed to create user");
      }

      const organization = await auth.api.createOrganization({
        headers: await headers(),
        body: {
          name,
          slug,
          type,
          userId: result.user.id,
        },
        asResponse: false,
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      await auth.api.signInMagicLink({
        headers: await headers(),
        body: {
          email: ownerEmail,
        },
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
