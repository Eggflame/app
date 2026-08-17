import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

const BRAND_UNPAID_INVOICE_STATUSES = ["open", "uncollectible"];

/** Currency locks once any invoice leaves "draft" (Stripe finalization). */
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

/** Brands list page: currency, billing status, open-invoice balances, and last activity. */
export const getBrandsWithBillingSummary = async () => {
  return await db.brand.findMany({
    select: {
      stripeCustomerId: true,
      currency: true,
      organization: { select: { id: true, name: true, createdAt: true } },
      campaigns: { select: { createdAt: true } },
      invoices: {
        select: {
          stripeInvoiceStatus: true,
          stripeInvoiceAmountDue: true,
          stripeInvoiceAmountPaid: true,
          createdAt: true,
        },
      },
    },
  });
};

type OpenInvoiceInput = {
  stripeInvoiceStatus: string | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceAmountPaid: number | null;
};

/** Count and balance of a brand's still-open invoices (the "Outstanding" column). */
export function deriveOpenInvoicesSummary(invoices: OpenInvoiceInput[]) {
  const open = invoices.filter(
    (invoice) =>
      invoice.stripeInvoiceStatus != null &&
      BRAND_UNPAID_INVOICE_STATUSES.includes(invoice.stripeInvoiceStatus),
  );
  const totalCents = open.reduce(
    (sum, invoice) =>
      sum +
      ((invoice.stripeInvoiceAmountDue ?? 0) -
        (invoice.stripeInvoiceAmountPaid ?? 0)),
    0,
  );
  return { count: open.length, totalCents };
}

type CreatedAtInput = { createdAt: Date };

/**
 * Most recent campaign or invoice creation, for the "Last activity" column.
 * Deliberately ignores updatedAt: background syncs touch records without any
 * real brand activity, which would make every brand look recently active.
 */
export function deriveLastActivity(
  campaigns: CreatedAtInput[],
  invoices: CreatedAtInput[],
): Date | null {
  const timestamps = [...campaigns, ...invoices].map((record) =>
    record.createdAt.getTime(),
  );
  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps));
}

export const getBrandByOrganizationId = async (organizationId: string) => {
  return await db.brand.findUnique({ where: { organizationId } });
};

export const getBrandPaymentSettings = async (brandId: string) => {
  return await db.brand.findUnique({
    where: { id: brandId },
    select: { paymentTerms: true, autoFinalizeInvoices: true },
  });
};

export const getBrandByStripeCustomerId = async (stripeCustomerId: string) => {
  return await db.brand.findFirst({
    where: { stripeCustomerId },
    select: { id: true, billingAddress: true },
  });
};

export const createBrand = async (data: Prisma.BrandUncheckedCreateInput) => {
  return await db.brand.create({ data });
};

export const updateBrand = async (
  id: string,
  data: Prisma.BrandUpdateInput,
) => {
  return await db.brand.update({ where: { id }, data });
};

export const getAllBrands = async () => {
  const rows = await db.brand.findMany({
    select: { id: true, organization: { select: { name: true } } },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((r) => ({ id: r.id, name: r.organization.name }));
};

export const getBrandsForCampaignCreate = async () => {
  const rows = await db.brand.findMany({
    select: {
      id: true,
      organizationId: true,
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
    organizationId: r.organizationId,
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
  const org = await db.organization.findFirst({
    where: { id: organizationId, brand: { isNot: null } },
    include: {
      brand: {
        include: {
          campaigns: {
            select: {
              id: true,
              name: true,
              status: true,
              createdAt: true,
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
          invoices: {
            select: {
              stripeInvoiceStatus: true,
              stripeInvoiceAmountDue: true,
              stripeInvoiceAmountPaid: true,
            },
          },
        },
      },
      members: {
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!org?.brand) return null;

  return {
    ...org,
    brand: {
      ...org.brand,
      campaigns: org.brand.campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
        createdAt: c.createdAt,
        lineItems: c.lineItems.map((li) => ({
          creator: li.creator ? { name: li.creator.organization.name } : null,
        })),
      })),
    },
  };
};
