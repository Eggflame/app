"use server";

import { enrichInvoices, getAllInvoices } from "@/features/invoices/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportPayoutsCsvAction = adminActionClient.action(
  async () => {
    const invoices = await getAllInvoices();
    const enriched = await enrichInvoices(invoices);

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
      const platformFee = Math.round(
        inv.amountPaid * (inv.platformFeeRate / 100),
      );
      const creatorAmount = inv.amountPaid - platformFee;
      const payoutStatus = inv.stripeTransferId
        ? "Released"
        : inv.status === "paid"
          ? "Pending"
          : "Waiting";

      return [
        inv.id,
        inv.brand.name,
        inv.creator.name,
        inv.campaign?.name ?? "",
        (inv.amountPaid / 100).toFixed(2),
        (platformFee / 100).toFixed(2),
        (creatorAmount / 100).toFixed(2),
        inv.status,
        payoutStatus,
        inv.paidAt ? inv.paidAt.toISOString() : "",
      ];
    });

    const csvLines = [
      headers.join(","),
      ...rows.map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      ),
    ];

    return { csv: csvLines.join("\n") };
  },
);
