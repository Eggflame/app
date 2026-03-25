import { Heading } from "@/components/shared/navigation/heading";
import { InvoiceTable } from "@/features/invoices/components/admin/invoice-table";
import { enrichInvoices, getAllInvoices } from "@/features/invoices/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminInvoicesPage() {
  await requireAdmin();

  const invoices = await getAllInvoices();
  const enriched = await enrichInvoices(invoices);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Invoices"
        description="Manage invoices sent to brands and payouts to creators."
      />
      <InvoiceTable data={enriched} />
    </div>
  );
}
