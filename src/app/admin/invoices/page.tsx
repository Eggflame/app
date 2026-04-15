import { Banknote, CheckCircle2, Clock } from "lucide-react";
import { Heading } from "@/components/shared/navigation/heading";
import { StatCard } from "@/components/shared/stat-card";
import { InvoiceTable } from "@/features/invoices/components/admin/data-table";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminInvoicesPage() {
  await requireAdmin();

  const invoices = await getAllInvoices();
  const enriched = toEnrichedInvoices(invoices);

  const totalInvoiced =
    enriched.reduce((sum, inv) => sum + (inv.amountDue ?? 0), 0) / 100;
  const paid = enriched.filter((inv) => inv.status === "paid").length;
  const pending = enriched.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  ).length;

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Invoices"
        description="Manage invoices sent to brands and payouts to creators."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Total Invoiced"
          value={`€${totalInvoiced.toLocaleString()}`}
          icon={Banknote}
        />
        <StatCard title="Paid" value={paid} icon={CheckCircle2} />
        <StatCard title="Pending" value={pending} icon={Clock} />
      </div>

      <InvoiceTable data={enriched} />
    </div>
  );
}
