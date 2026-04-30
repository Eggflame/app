import type { Organization } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export type OrganizationType = "brand" | "creator" | "platform";

export const getOrganizationsPaginated = async (options: {
  cursor?: string | null;
  pageSize?: number;
  order?: "asc" | "desc" | null;
  type?: OrganizationType;
}) => {
  const take = options.pageSize ?? 20;
  const where =
    options.type === "brand"
      ? { brand: { isNot: null } }
      : options.type === "creator"
        ? { creator: { isNot: null } }
        : options.type === "platform"
          ? { platform: { isNot: null } }
          : undefined;

  return await db.organization.findMany({
    where,
    take: take + 1,
    ...(options.cursor ? { skip: 1, cursor: { id: options.cursor } } : {}),
    orderBy: { createdAt: options.order ?? "desc" },
  });
};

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

export const deleteOrganizationById = async (id: string) => {
  return await db.organization.delete({ where: { id } });
};

export const canDeleteOrganization = async (
  id: string,
): Promise<{ success: boolean; message: string }> => {
  const brand = await db.brand.findUnique({ where: { organizationId: id } });
  const creator = await db.creator.findUnique({
    where: { organizationId: id },
  });

  if (brand) {
    const activeCampaigns = await db.campaign.count({
      where: {
        brandId: brand.id,
        status: { in: ["active", "completed"] },
      },
    });
    if (activeCampaigns > 0) {
      return {
        success: false,
        message: `Has ${activeCampaigns} active/completed campaign${activeCampaigns !== 1 ? "s" : ""}`,
      };
    }

    const invoiceCount = await db.invoice.count({
      where: { brandId: brand.id },
    });
    if (invoiceCount > 0) {
      return {
        success: false,
        message: `Has ${invoiceCount} invoice${invoiceCount !== 1 ? "s" : ""}`,
      };
    }
  }

  if (creator) {
    const creatorActiveCampaigns = await db.campaign.count({
      where: {
        lineItems: { some: { creatorId: creator.id } },
        status: { in: ["active", "completed"] },
      },
    });
    if (creatorActiveCampaigns > 0) {
      return {
        success: false,
        message: `Has ${creatorActiveCampaigns} active/completed campaign${creatorActiveCampaigns !== 1 ? "s" : ""} as creator`,
      };
    }

    const payoutCount = await db.payout.count({
      where: { lineItem: { creatorId: creator.id } },
    });
    if (payoutCount > 0) {
      return {
        success: false,
        message: `Has ${payoutCount} payout${payoutCount !== 1 ? "s" : ""}`,
      };
    }
  }

  return { success: true, message: "Safe to delete" };
};
