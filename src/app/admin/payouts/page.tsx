import { Banknote, CheckCircle2, Clock, FileText } from "lucide-react";
import { Heading } from "@/components/shared/navigation/heading";
import { StatCard } from "@/components/shared/stat-card";
import { ExportCsvButton } from "@/features/invoices/components/admin/payouts/export-csv-button";
import { PayoutsTable } from "@/features/invoices/components/admin/payouts/payouts-table";
import { enrichInvoices, getAllInvoices } from "@/features/invoices/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminPayoutsPage() {
  await requireAdmin();

  const invoices = await getAllInvoices();
  const enriched = await enrichInvoices(invoices);

  const totalInvoices = enriched.length;
  const awaitingPayment = enriched.filter(
    (inv) => inv.status === "open",
  ).length;
  const pendingRelease = enriched.filter(
    (inv) => inv.status === "paid" && !inv.stripeTransferId,
  ).length;
  const released = enriched.filter(
    (inv) => inv.stripeTransferId !== null,
  ).length;

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Payouts"
        description="Manage creator payouts and release transfers."
        action={<ExportCsvButton />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Invoices"
          value={totalInvoices}
          icon={FileText}
        />
        <StatCard
          title="Awaiting Payment"
          value={awaitingPayment}
          icon={Clock}
        />
        <StatCard
          title="Pending Release"
          value={pendingRelease}
          icon={Banknote}
        />
        <StatCard title="Released" value={released} icon={CheckCircle2} />
      </div>

      <PayoutsTable data={enriched} />
    </div>
  );
}
