import type { Organization } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export type OrganizationType = "brand" | "creator" | "platform";

export const getOrganizationBySlug = async (slug: string) => {
  return await db.organization.findUnique({ where: { slug } });
};

export const getOrganizationById = async (id: string) => {
  return await db.organization.findUnique({ where: { id } });
};

export const createOrganization = async ({
  name,
  slug,
}: {
  name: string;
  slug: string;
}) => {
  return await db.organization.create({
    data: { name, slug, createdAt: new Date() },
  });
};

export const updateOrganization = async (
  id: string,
  data: Partial<Omit<Organization, "id" | "createdAt">>,
) => {
  return await db.organization.update({ where: { id }, data });
};

/**
 * An organisation created by the add-creator flow is named after the invite
 * email, so a corrected email has to carry its organisation along. Only the
 * ones whose name is still that old email are touched; a renamed
 * organisation keeps the name an admin gave it.
 */
export const renameOwnedOrganizations = async ({
  userId,
  fromName,
  toName,
}: {
  userId: string;
  fromName: string;
  toName: string;
}) => {
  return await db.organization.updateMany({
    where: {
      name: fromName,
      members: { some: { userId, role: "owner" } },
    },
    data: { name: toName },
  });
};

/**
 * Cascade-deletes an organisation and its domain subtype rows in one
 * transaction. Brands drop their campaigns first; the eligibility gate
 * (`canDeleteOrganization`) must have already cleared invoices/payouts.
 */
export const deleteOrganizationCascade = async (params: {
  organizationId: string;
  brandId?: string;
  creatorId?: string;
}) => {
  await db.$transaction(async (tx) => {
    if (params.brandId) {
      await tx.campaign.deleteMany({ where: { brandId: params.brandId } });
      await tx.brand.delete({ where: { id: params.brandId } });
    }
    if (params.creatorId) {
      await tx.creator.delete({ where: { id: params.creatorId } });
    }
    await tx.organization.delete({ where: { id: params.organizationId } });
  });
};

export const deriveDeleteBlocker = (
  kind: "brand" | "creator",
  counts: { activeOrCompletedCampaigns: number; documents: number },
): string | null => {
  const { activeOrCompletedCampaigns, documents } = counts;
  if (activeOrCompletedCampaigns > 0) {
    const suffix = kind === "creator" ? " as creator" : "";
    return `Has ${activeOrCompletedCampaigns} active/completed campaign${activeOrCompletedCampaigns !== 1 ? "s" : ""}${suffix}`;
  }
  if (documents > 0) {
    const noun = kind === "creator" ? "payout" : "invoice";
    return `Has ${documents} ${noun}${documents !== 1 ? "s" : ""}`;
  }
  return null;
};

export const canDeleteOrganization = async (
  id: string,
): Promise<{ success: boolean; message: string }> => {
  const [brand, creator] = await Promise.all([
    db.brand.findUnique({ where: { organizationId: id } }),
    db.creator.findUnique({ where: { organizationId: id } }),
  ]);

  if (brand) {
    const activeCampaigns = await db.campaign.count({
      where: {
        brandId: brand.id,
        status: { in: ["active", "completed"] },
      },
    });
    const invoiceCount =
      activeCampaigns > 0
        ? 0
        : await db.invoice.count({ where: { brandId: brand.id } });
    const message = deriveDeleteBlocker("brand", {
      activeOrCompletedCampaigns: activeCampaigns,
      documents: invoiceCount,
    });
    if (message) {
      return { success: false, message };
    }
  }

  if (creator) {
    const creatorActiveCampaigns = await db.campaign.count({
      where: {
        lineItems: { some: { creatorId: creator.id } },
        status: { in: ["active", "completed"] },
      },
    });
    const payoutCount =
      creatorActiveCampaigns > 0
        ? 0
        : await db.payout.count({
            where: { lineItem: { creatorId: creator.id } },
          });
    const message = deriveDeleteBlocker("creator", {
      activeOrCompletedCampaigns: creatorActiveCampaigns,
      documents: payoutCount,
    });
    if (message) {
      return { success: false, message };
    }
  }

  return { success: true, message: "Safe to delete" };
};
