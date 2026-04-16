"use server";

import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { getAllPayouts } from "@/features/payouts/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportPayoutsCsvAction = adminActionClient.action(
  async () => {
    const [invoices, payouts] = await Promise.all([
      getAllInvoices(),
      getAllPayouts(),
    ]);
    const enriched = toEnrichedInvoices(invoices);

    // Build a map of campaignId -> payouts for quick lookup
    const payoutsByCampaignId = new Map<string, typeof payouts>();
    for (const p of payouts) {
      const existing = payoutsByCampaignId.get(p.campaignId) ?? [];
      existing.push(p);
      payoutsByCampaignId.set(p.campaignId, existing);
    }

    const headers = [
      "Invoice ID",
      "Brand",
      "Campaign",
      "Amount",
      "Status",
      "Payout Status",
      "Paid Date",
    ];

    const rows = enriched.map((inv) => {
      const campaignPayouts = payoutsByCampaignId.get(inv.campaign.id) ?? [];
      const allReleased =
        campaignPayouts.length > 0 &&
        campaignPayouts.every((p) => p.stripeTransferId);
      const someReleased = campaignPayouts.some((p) => p.stripeTransferId);

      let payoutStatus = "awaiting_payment";
      if (allReleased) payoutStatus = "released";
      else if (someReleased) payoutStatus = "partial";
      else if (inv.status === "paid") payoutStatus = "pending";

      return [
        inv.id,
        inv.brand.name,
        inv.campaign.name,
        (inv.amountPaid / 100).toFixed(2),
        inv.status,
        payoutStatus,
        inv.paidAt ? inv.paidAt.toISOString() : "",
      ];
    });

    return { csv: buildCsv(headers, rows) };
  },
);
