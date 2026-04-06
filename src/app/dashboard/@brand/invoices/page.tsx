import { Heading } from "@/components/shared/navigation/heading";
import { BrandInvoiceTable } from "@/features/invoices/components/dashboard/data-table";
import { enrichInvoices, getInvoicesByBrandId } from "@/features/invoices/db";
import { requireBrand } from "@/lib/auth-helpers";

export default async function BrandInvoicesPage() {
  const auth = await requireBrand();

  const invoices = await getInvoicesByBrandId(auth.organization?.id || "");
  const enriched = await enrichInvoices(invoices);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Invoices"
        description="View and pay invoices for campaign work."
      />
      <BrandInvoiceTable data={enriched} />
    </div>
  );
}
