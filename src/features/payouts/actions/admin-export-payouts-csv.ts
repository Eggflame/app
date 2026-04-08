"use server";

import { enrichInvoices, getAllInvoices } from "@/features/invoices/db";
import { getAllPayouts } from "@/features/payouts/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportPayoutsCsvAction = adminActionClient.action(
  async () => {
    const [invoices, payouts] = await Promise.all([
      getAllInvoices(),
      getAllPayouts(),
    ]);
    const enriched = await enrichInvoices(invoices);

    // Build a map of campaignId -> payout for quick lookup
    const payoutByCampaignId = new Map(
      payouts.map((p) => [p.campaignId, p]),
    );

    const headers = [
      "Invoice ID",
      "Brand",
      "Creator",
      "Campaign",
      "Amount",
      "Platform Fee",
      "Creator Amount",
      "Status",
      "Payout Status",
      "Paid Date",
    ];

    const rows = enriched.map((inv) => {
      const payout = payoutByCampaignId.get(inv.campaign.id);
      const feeRate = payout?.platformFeeRate ?? 0;
      const platformFee = Math.round(inv.amountPaid * (feeRate / 100));
      const creatorAmount = inv.amountPaid - platformFee;
      const payoutStatus = payout?.stripeTransferId
        ? "Released"
        : inv.status === "paid"
          ? "Pending"
          : "Waiting";

      return [
        inv.id,
        inv.brand.name,
        inv.creator.name,
        inv.campaign.name,
        (inv.amountPaid / 100).toFixed(2),
        (platformFee / 100).toFixed(2),
        (creatorAmount / 100).toFixed(2),
        inv.status,
        payoutStatus,
        inv.paidAt ? inv.paidAt.toISOString() : "",
      ];
    });

    return { csv: buildCsv(headers, rows) };
  },
);
