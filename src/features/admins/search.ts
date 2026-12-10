import { z } from "zod";
import { db } from "@/lib/prisma";

const RESULTS_PER_GROUP = 5;

export const searchRecordsSchema = z.object({
  query: z.string().trim().min(2).max(100),
});

export type SearchHit = { href: string; label: string; detail: string | null };

export type SearchResults = {
  brands: SearchHit[];
  creators: SearchHit[];
  campaigns: SearchHit[];
  invoices: SearchHit[];
};

export async function searchRecords(query: string): Promise<SearchResults> {
  const contains = { contains: query, mode: "insensitive" as const };
  const organizationName = { organization: { name: contains } };
  const pick = {
    organizationId: true,
    organization: { select: { name: true } },
  };

  const [brands, creators, campaigns, invoices] = await Promise.all([
    db.brand.findMany({
      where: organizationName,
      select: pick,
      take: RESULTS_PER_GROUP,
    }),
    db.creator.findMany({
      where: organizationName,
      select: pick,
      take: RESULTS_PER_GROUP,
    }),
    db.campaign.findMany({
      where: { name: contains },
      select: {
        id: true,
        name: true,
        brand: { select: { organization: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: RESULTS_PER_GROUP,
    }),
    db.invoice.findMany({
      where: {
        OR: [
          { stripeInvoiceNumber: contains },
          // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: slow admin invoice search by campaign name (#1027)
          { campaign: { name: contains } },
        ],
      },
      select: {
        id: true,
        stripeInvoiceNumber: true,
        campaign: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: RESULTS_PER_GROUP,
    }),
  ]);

  return {
    brands: brands.map((b) => ({
      href: `/admin/brands/${b.organizationId}`,
      label: b.organization.name,
      detail: null,
    })),
    creators: creators.map((c) => ({
      href: `/admin/creators/${c.organizationId}`,
      label: c.organization.name,
      detail: null,
    })),
    campaigns: campaigns.map((c) => ({
      href: `/admin/campaigns/${c.id}`,
      label: c.name,
      detail: c.brand.organization.name,
    })),
    invoices: invoices.map((i) => ({
      href: `/admin/invoices/${i.id}`,
      label: i.campaign.name,
      detail: i.stripeInvoiceNumber ?? "Draft",
    })),
  };
}
