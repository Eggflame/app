import { Banknote, CheckCircle2, Clock, FileText } from "lucide-react";
import { Heading } from "@/components/shared/navigation/heading";
import { StatCard } from "@/components/shared/stat-card";
import { enrichInvoices, getAllInvoices } from "@/features/invoices/db";
import type { PayoutRow } from "@/features/payouts/components/admin/columns";
import { ExportCsvButton } from "@/features/payouts/components/admin/export-csv-button";
import { PayoutsTable } from "@/features/payouts/components/admin/payouts-table";
import { getAllPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminPayoutsPage() {
  await requireAdmin();

  const [invoices, payouts] = await Promise.all([
    getAllInvoices(),
    getAllPayouts(),
  ]);
  const enriched = await enrichInvoices(invoices);

  // Build maps from payout records for quick lookup
  const payoutByCampaignId = new Map<
    string,
    { id: string; stripeTransferId: string | null }
  >();
  const creatorByCampaignId = new Map<
    string,
    { id: string; name: string }
  >();
  for (const p of payouts) {
    if (!payoutByCampaignId.has(p.campaignId)) {
      payoutByCampaignId.set(p.campaignId, {
        id: p.id,
        stripeTransferId: p.stripeTransferId,
      });
    }
    if (!creatorByCampaignId.has(p.campaignId) && p.lineItem?.creator) {
      creatorByCampaignId.set(p.campaignId, {
        id: p.lineItem.creator.id,
        name: p.lineItem.creator.name,
      });
    }
  }

  const rows: PayoutRow[] = enriched.map((inv) => {
    const payout = payoutByCampaignId.get(inv.campaign.id);
    const creator = creatorByCampaignId.get(inv.campaign.id);
    return {
      ...inv,
      payout: payout ?? null,
      creator: creator ?? null,
    };
  });

  const totalInvoices = rows.length;
  const awaitingPayment = rows.filter((row) => row.status === "open").length;
  const pendingRelease = rows.filter(
    (row) => row.status === "paid" && !row.payout?.stripeTransferId,
  ).length;
  const released = rows.filter(
    (row) => row.payout?.stripeTransferId != null,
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

      <PayoutsTable data={rows} />
    </div>
  );
}
