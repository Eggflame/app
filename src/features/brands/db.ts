import { db } from "@/lib/prisma";

/**
 * A brand's currency is locked once any of its invoices has been finalized
 * in Stripe. Stripe finalizes an invoice when its status moves out of
 * "draft" (so "open", "paid", "uncollectible", "void" all count as finalized).
 */
export const isBrandCurrencyLocked = async (brandId: string) => {
  const finalized = await db.invoice.findFirst({
    where: {
      brandId,
      stripeInvoiceStatus: { not: null, notIn: ["draft"] },
    },
    select: { id: true },
  });
  return finalized !== null;
};

export const getAllBrands = async () => {
  const rows = await db.brand.findMany({
    select: { id: true, organization: { select: { name: true } } },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((r) => ({ id: r.id, name: r.organization.name }));
};

/**
 * Brands shaped for the campaign-create page's BRAND card. Returns the
 * billing address and Stripe context the admin needs to confirm the
 * right entity is being invoiced.
 */
export const getBrandsForCampaignCreate = async () => {
  const rows = await db.brand.findMany({
    select: {
      id: true,
      currency: true,
      stripeCustomerId: true,
      taxId: true,
      billingAddress: true,
      organization: { select: { name: true, slug: true } },
    },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.organization.name,
    slug: r.organization.slug,
    currency: r.currency,
    stripeCustomerId: r.stripeCustomerId,
    taxId: r.taxId,
    billingAddress: r.billingAddress,
  }));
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
