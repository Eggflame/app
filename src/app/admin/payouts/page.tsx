import { Heading } from "@/components/shared/navigation/heading";
import type { AdminPayoutRow } from "@/features/payouts/components/admin/columns";
import { PayoutsTable } from "@/features/payouts/components/admin/payouts-table";
import { getAllPayoutsForAdminList } from "@/features/payouts/db";
import { distributePlatformFeeAcrossPayouts } from "@/features/payouts/transfer-math";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminPayoutsPage() {
  await requireAdmin();

  const payouts = await getAllPayoutsForAdminList();

  // Group payouts by campaign so we can compute each payout's
  // proportional share of the campaign's single platformFeeAmount.
  // Distribution lives in `distributePlatformFeeAcrossPayouts` (pure).
  // The page only orchestrates the inputs.
  const feeSharesByPayoutId = new Map<string, number>();
  const byCampaign = new Map<string, typeof payouts>();
  for (const p of payouts) {
    const bucket = byCampaign.get(p.campaignId) ?? [];
    bucket.push(p);
    byCampaign.set(p.campaignId, bucket);
  }
  for (const bucket of byCampaign.values()) {
    const amounts = bucket.map((p) => p.lineItem?.amount ?? 0);
    const fee = bucket[0]?.campaign.platformFeeAmount ?? 0;
    const shares = distributePlatformFeeAcrossPayouts({
      payoutLineItemAmounts: amounts,
      campaignPlatformFeeAmount: fee,
    });
    bucket.forEach((p, i) => {
      feeSharesByPayoutId.set(p.id, shares[i] ?? 0);
    });
  }

  const rows: AdminPayoutRow[] = payouts.map((p) => {
    const lineItemAmount = p.lineItem?.amount ?? 0;
    const feeShare = feeSharesByPayoutId.get(p.id) ?? 0;
    const invoice = p.campaign.invoices[0] ?? null;
    return {
      id: p.id,
      brand: {
        id: p.campaign.brand.id,
        name: p.campaign.brand.organization.name,
        slug: p.campaign.brand.organization.slug,
      },
      creator: p.lineItem?.creator
        ? {
            id: p.lineItem.creator.id,
            name: p.lineItem.creator.organization.name,
            slug: p.lineItem.creator.organization.slug,
          }
        : null,
      campaign: {
        id: p.campaign.id,
        name: p.campaign.name,
        status: p.campaign.status,
        currency: p.campaign.currency,
        totalCents:
          p.campaign.lineItems.reduce((s, li) => s + li.amount, 0) +
          p.campaign.platformFeeAmount,
      },
      lineItemAmountCents: lineItemAmount,
      deliverable: p.lineItem?.deliverable ?? null,
      feeShareCents: feeShare,
      amountCents: lineItemAmount + feeShare,
      creatorAmountCents: lineItemAmount,
      currency: p.currency || p.campaign.currency || "EUR",
      invoice: invoice
        ? {
            statusKey: invoice.stripeInvoiceStatus ?? "draft",
            amountDueCents: invoice.stripeInvoiceAmountDue ?? 0,
            amountPaidCents: invoice.stripeInvoiceAmountPaid ?? 0,
            paidAt: invoice.stripeInvoicePaidAt,
          }
        : null,
      payout: {
        stripeTransferId: p.stripeTransferId,
        transferCreatedAt: p.stripeTransferCreatedAt,
      },
      selfBilledInvoice: p.selfBilledInvoice
        ? {
            number: p.selfBilledInvoice.stripeInvoiceNumber,
            hostedUrl: p.selfBilledInvoice.stripeInvoiceHostedUrl,
            pdfUrl: p.selfBilledInvoice.stripeInvoicePdf,
          }
        : null,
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
