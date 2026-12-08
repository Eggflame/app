// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { InvoiceTable } from "@/features/invoices/components/admin/data-table";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Invoices" };

export default async function AdminInvoicesPage() {
  await requireAdmin();

  const invoices = await getAllInvoices();
  const enriched = toEnrichedInvoices(invoices);

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Invoices" description="Manage invoices sent to brands." />

      <InvoiceTable data={enriched} />
    </div>
  );
}
