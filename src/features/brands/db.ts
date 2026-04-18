import { db } from "@/lib/prisma";

export const getAllBrands = async () => {
  const rows = await db.brand.findMany({
    select: { id: true, organization: { select: { name: true } } },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((r) => ({ id: r.id, name: r.organization.name }));
};

export const getBrandsWithMembers = async () => {
  return await db.organization.findMany({
    where: { brand: { isNot: null } },
    include: {
      members: { where: { role: "owner" }, include: { user: true } },
    },
  });
};

export const getBrandDetail = async (organizationId: string) => {
  return await db.organization.findFirst({
    where: { id: organizationId, brand: { isNot: null } },
    include: {
      brand: {
        include: {
          campaigns: {
            include: {
              lineItems: {
                where: { creatorId: { not: null } },
                select: {
                  creator: {
                    select: { organization: { select: { name: true } } },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
};
