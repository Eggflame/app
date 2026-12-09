// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { deriveDeleteBlocker } from "@/features/admins/db";
import { BrandsDataTable } from "@/features/brands/components/admin/brands-data-table";
import { getBrandsForAdminTable } from "@/features/brands/db";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Brands" };

export default async function BrandsPage() {
  await requireAdmin();

  const brands = await getBrandsForAdminTable();

  const rows = brands.map((brand) => ({
    id: brand.organization.id,
    name: brand.organization.name,
    createdAt: brand.organization.createdAt,
    currency: brand.currency,
    country: brand.billingAddress?.country ?? null,
    hasStripeCustomer: brand.stripeCustomerId != null,
    activeCampaignCount: brand.campaigns.filter(
      (c) => c.status === "active" && c.archivedAt == null,
    ).length,
    deleteBlocker: deriveDeleteBlocker("brand", {
      activeOrCompletedCampaigns: brand.campaigns.filter((c) =>
        ["active", "completed"].includes(c.status),
      ).length,
      documents: brand._count.invoices,
    }),
  }));

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Brands" description="Manage your brands and users." />
      <BrandsDataTable data={rows} />
    </div>
  );
}
