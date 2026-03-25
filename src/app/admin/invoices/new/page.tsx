import { Heading } from "@/components/shared/navigation/heading";
import { CreateInvoiceForm } from "@/features/invoices/components/admin/create-invoice-form";
import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function NewInvoicePage() {
  await requireAdmin();

  const [brands, creators, campaigns] = await Promise.all([
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
    getAllCampaignsWithRelations(),
  ]);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Create Invoice"
        description="Send an invoice to a brand for creator work."
      />
      <CreateInvoiceForm
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        creators={creators.map((c) => ({ id: c.id, name: c.name }))}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
