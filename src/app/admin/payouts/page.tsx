import { Heading } from "@/components/shared/navigation/heading";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import type { PayoutRow } from "@/features/payouts/components/admin/columns";
import { PayoutsTable } from "@/features/payouts/components/admin/payouts-table";
import { getAllPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminPayoutsPage() {
  await requireAdmin();

  const [invoices, payouts] = await Promise.all([
    getAllInvoices(),
    getAllPayouts(),
  ]);
  const enriched = toEnrichedInvoices(invoices);

  // Build maps from payout records for quick lookup
  const payoutByCampaignId = new Map<
    string,
    { id: string; stripeTransferId: string | null }
  >();
  const creatorByCampaignId = new Map<string, { id: string; name: string }>();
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
        name: p.lineItem.creator.organization.name,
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

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Payouts"
        description="Manage creator payouts and release transfers."
      />

      <PayoutsTable data={rows} />
    </div>
  );
}
