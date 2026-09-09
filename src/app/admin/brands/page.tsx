import { Heading } from "@/components/shared/navigation/heading";
import { BrandsDataTable } from "@/features/brands/components/admin/brands-data-table";
import {
  deriveLastActivity,
  getBrandsForAdminTable,
} from "@/features/brands/db";
import { requireAdmin } from "@/lib/auth-helpers";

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
    activeCampaignCount: brand.campaigns.filter((c) => c.status === "active")
      .length,
    lastActivity: deriveLastActivity(brand.campaigns, brand.invoices),
  }));

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Brands" description="Manage your brands and users." />
      <BrandsDataTable data={rows} />
    </div>
  );
}
