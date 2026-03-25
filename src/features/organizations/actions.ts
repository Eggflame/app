"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { countryTaxIdMap } from "@/consts";
import { deleteCampaignsByOrganizationId } from "@/features/campaigns/db";
import {
  deleteOrganizationById,
  getOrganizationById,
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import {
  createBrandSchema,
  createCreatorSchema,
  createOrganizationSchema,
  updateOrganizationProfileSchema,
} from "@/features/organizations/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import {
  ActionError,
  adminActionClient,
  authActionClient,
} from "@/lib/server-actions";
import { stripe } from "@/lib/stripe";

// --- organization actions (authenticated user) ---

export const updateOrganizationProfileAction = authActionClient
  .inputSchema(updateOrganizationProfileSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { organizationId, name, slug, type, ...rest } = parsedInput;
    const { organization } = ctx;

    if (organization.id !== organizationId) {
      throw new ActionError(
        "You are not authorized to update this organization",
      );
    }

    try {
      await auth.api.updateOrganization({
        body: {
          organizationId,
          data: {
            name,
            slug,
            type,
            onboardingComplete: true,
            metadata: {
              ...rest,
            },
          },
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while updating organization profile",
      );
    }
    logger.info("Organization profile updated successfully");
  });

// --- admin organization actions ---

const updateOrganizationSchema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

export const adminUpdateOrganizationAction = adminActionClient
  .inputSchema(updateOrganizationSchema)
  .action(async ({ parsedInput }) => {
    const existing = await getOrganizationById(parsedInput.id);

    if (!existing) {
      throw new ActionError("Organization not found");
    }

    // Check slug uniqueness if changed
    if (parsedInput.slug !== existing.slug) {
      const slugTaken = await getOrganizationBySlug(parsedInput.slug);
      if (slugTaken) {
        throw new ActionError("Slug is already taken");
      }
    }

    const updated = await updateOrganization(parsedInput.id, {
      name: parsedInput.name,
      slug: parsedInput.slug,
    });

    return updated;
  });

export const adminDeleteOrganizationAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const org = await getOrganizationById(parsedInput.id);

    if (!org) {
      throw new ActionError("Organization not found");
    }

    await deleteCampaignsByOrganizationId(parsedInput.id);
    await deleteOrganizationById(parsedInput.id);

    return { type: org.type };
  });

export const adminCreateOrganizationAction = adminActionClient
  .inputSchema(createOrganizationSchema)
  .action(
    async ({ parsedInput: { name, slug, type, ownerEmail, ownerName } }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      const result = await auth.api.createUser({
        body: {
          email: ownerEmail,
          name: ownerName,
          role: "user",
        },
        headers: await headers(),
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating organization ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
          type,
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      logger.info(`Organization created with ID ${organization.id}`);

      logger.info(
        `User ${ownerEmail} added to organization ${organization.id}`,
      );

      await auth.api.sendVerificationOTP({
        body: {
          email: ownerEmail,
          type: "sign-in",
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );

export const adminCreateBrandAction = adminActionClient
  .inputSchema(createBrandSchema)
  .action(
    async ({
      parsedInput: { name, slug, ownerEmail, ownerName, billingAddress, taxId },
    }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      const result = await auth.api.createUser({
        body: {
          email: ownerEmail,
          name: ownerName,
          role: "user",
        },
        headers: await headers(),
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating brand ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
          type: "brand",
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      // Save optional billing info
      if (billingAddress) {
        await updateOrganization(organization.id, {
          billingAddress: {
            line1: billingAddress.line1,
            line2: billingAddress.line2 ?? null,
            city: billingAddress.city,
            state: billingAddress.state ?? null,
            postalCode: billingAddress.postalCode,
            country: billingAddress.country,
          },
          taxId: taxId || null,
        });

        // Sync billing to Stripe customer
        const org = await getOrganizationById(organization.id);
        if (org?.stripeCustomerId) {
          try {
            await stripe.customers.update(org.stripeCustomerId, {
              address: {
                line1: billingAddress.line1,
                line2: billingAddress.line2 || undefined,
                city: billingAddress.city,
                state: billingAddress.state || undefined,
                postal_code: billingAddress.postalCode,
                country: billingAddress.country,
              },
            });

            if (taxId) {
              const taxIdTypes = countryTaxIdMap.get(billingAddress.country);
              if (taxIdTypes?.[0]) {
                await stripe.customers.createTaxId(org.stripeCustomerId, {
                  type: taxIdTypes[0],
                  value: taxId,
                });
              }
            }
          } catch (e: unknown) {
            logger.error({ err: e }, "Failed to sync billing to Stripe");
          }
        }
      }

      logger.info(`Brand created with ID ${organization.id}`);

      await auth.api.sendVerificationOTP({
        body: {
          email: ownerEmail,
          type: "sign-in",
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );

export const adminCreateCreatorAction = adminActionClient
  .inputSchema(createCreatorSchema)
  .action(async ({ parsedInput: { name, slug, ownerEmail, ownerName } }) => {
    const existingOrganization = await getOrganizationBySlug(slug);

    if (existingOrganization) {
      throw new ActionError("Organization already exists");
    }

    const result = await auth.api.createUser({
      body: {
        email: ownerEmail,
        name: ownerName,
        role: "user",
      },
      headers: await headers(),
    });

    if (!result.user) {
      throw new ActionError("Failed to create user");
    }

    logger.info(`Creating creator ${name} with owner ${ownerEmail}`);
    const organization = await auth.api.createOrganization({
      body: {
        name,
        slug,
        userId: result.user.id,
        type: "creator",
      },
    });

    if (!organization) {
      throw new ActionError("Failed to create organization");
    }

    logger.info(`Creator created with ID ${organization.id}`);

    await auth.api.sendVerificationOTP({
      body: {
        email: ownerEmail,
        type: "sign-in",
      },
      headers: await headers(),
    });

    return {
      success: true,
      orgId: organization.id,
    };
  });

const setApprovalStatusSchema = z.object({
  organizationId: z.string(),
  status: z.enum(["approved", "rejected"]),
});

export const adminSetApprovalStatusAction = adminActionClient
  .inputSchema(setApprovalStatusSchema)
  .action(async ({ parsedInput }) => {
    const org = await getOrganizationById(parsedInput.organizationId);

    if (!org) {
      throw new ActionError("Organization not found");
    }

    await updateOrganization(parsedInput.organizationId, {
      approvalStatus: parsedInput.status,
    });

    logger.info(
      `Approval status set to ${parsedInput.status} for org ${parsedInput.organizationId}`,
    );

    return { success: true };
  });

// --- admin member/invitation actions ---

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

export const adminCancelInvitationAction = adminActionClient
  .inputSchema(z.object({ invitationId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.cancelInvitation({
      body: { invitationId: parsedInput.invitationId },
      headers: {},
    });

    return { success: true };
  });
