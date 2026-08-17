import { Heading } from "@/components/shared/navigation/heading";
import { BrandsDataTable } from "@/features/brands/components/admin/brands-data-table";
import {
  deriveLastActivity,
  deriveOpenInvoicesSummary,
  getBrandsWithBillingSummary,
} from "@/features/brands/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function BrandsPage() {
  await requireAdmin();

  const brands = await getBrandsWithBillingSummary();

  const rows = brands.map((brand) => {
    const { count: openInvoiceCount, totalCents: outstandingCents } =
      deriveOpenInvoicesSummary(brand.invoices);

    return {
      id: brand.organization.id,
      name: brand.organization.name,
      type: "brand" as const,
      createdAt: brand.organization.createdAt,
      currency: brand.currency,
      billingActive: brand.stripeCustomerId != null,
      openInvoiceCount,
      outstandingCents,
      lastActivity: deriveLastActivity(brand.campaigns, brand.invoices),
    };
  });

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Brands" description="Manage your brands and users." />
      <BrandsDataTable data={rows} />
    </div>
  );
}
