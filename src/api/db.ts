import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export type OrganizationKind = "brand" | "creator";

export const findOrganizationKind = async (
  organizationId: string,
): Promise<OrganizationKind | null> => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
    select: {
      brand: { select: { id: true } },
      creator: { select: { id: true } },
    },
  });

  if (organization?.brand) return "brand";
  if (organization?.creator) return "creator";
  return null;
};

export const VISIBLE_CAMPAIGN_STATUSES = [
  "active",
  "completed",
  "cancelled",
] as const;

const campaignScopes = {
  brand: (organizationId) => ({ brand: { organizationId } }),
  creator: () => null,
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Prisma.CampaignWhereInput | null
>;

export const listCampaigns = async ({
  organizationId,
  kind,
  cursor,
  pageSize,
}: {
  organizationId: string;
  kind: OrganizationKind;
  cursor?: string;
  pageSize: number;
}) => {
  const scope = campaignScopes[kind](organizationId);

  if (!scope) return { data: [], nextCursor: null };

  const rows = await db.campaign.findMany({
    where: {
      ...scope,
      status: { in: [...VISIBLE_CAMPAIGN_STATUSES] },
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: pageSize + 1,
    select: {
      id: true,
      name: true,
      status: true,
      currency: true,
      brief: true,
      createdAt: true,
      activatedAt: true,
      completedAt: true,
      brand: { select: { id: true, organization: { select: { name: true } } } },
    },
  });

  const page = rows.slice(0, pageSize);

  return {
    data: page.map(
      ({ brand, createdAt, activatedAt, completedAt, ...campaign }) => ({
        ...campaign,
        brand: { id: brand.id, name: brand.organization.name },
        createdAt: createdAt.toISOString(),
        activatedAt: activatedAt?.toISOString() ?? null,
        completedAt: completedAt?.toISOString() ?? null,
      }),
    ),
    nextCursor: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
  };
};
