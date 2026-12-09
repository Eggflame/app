// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import type { AdminPayoutRow } from "@/features/payouts/components/admin/columns";
import { PayoutsTable } from "@/features/payouts/components/admin/payouts-table";
import { getAllPayoutsForAdminList } from "@/features/payouts/db";
import { distributePlatformFeeAcrossPayouts } from "@/features/payouts/transfer-math";
import { requireAdmin } from "@/lib/auth-helpers";
import { getRatesForBase } from "@/lib/fx";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { asCents, type Cents, sumCents } from "@/lib/money";

export const metadata: Metadata = { title: "Payouts" };

export default async function AdminPayoutsPage() {
  await requireAdmin();

  const payouts = await getAllPayoutsForAdminList();

  // Group payouts by campaign so we can compute each payout's
  // proportional share of the campaign's single platformFeeAmount.
  // Distribution lives in `distributePlatformFeeAcrossPayouts` (pure).
  // The page only orchestrates the inputs.
  const feeSharesByPayoutId = new Map<string, Cents>();
  const byCampaign = new Map<string, typeof payouts>();
  for (const p of payouts) {
    const bucket = byCampaign.get(p.campaignId) ?? [];
    bucket.push(p);
    byCampaign.set(p.campaignId, bucket);
  }
  for (const bucket of byCampaign.values()) {
    const amounts = bucket.map(
      (p) => asCents(p.lineItem?.amount) ?? sumCents(),
    );
    const fee = asCents(bucket[0]?.campaign.platformFeeAmount) ?? sumCents();
    const shares = distributePlatformFeeAcrossPayouts({
      payoutLineItemAmounts: amounts,
      campaignPlatformFeeAmount: fee,
    });
    bucket.forEach((p, i) => {
      feeSharesByPayoutId.set(p.id, shares[i] ?? sumCents());
    });
  }

  // Unreleased cross-currency payouts show an estimate in the creator's
  // currency; fetch each needed rate table once, not per row.
  const estimateBases = new Set<string>();
  for (const p of payouts) {
    const creatorCurrency = p.lineItem?.creator?.currency;
    const base = (p.currency || p.campaign.currency || "EUR").toUpperCase();
    if (
      !p.stripeTransferId &&
      creatorCurrency &&
      creatorCurrency.toUpperCase() !== base
    ) {
      estimateBases.add(base);
    }
  }
  const ratesByBase = new Map(
    await Promise.all(
      [...estimateBases].map(
        async (base) => [base, await getRatesForBase(base)] as const,
      ),
    ),
  );

  const rows: AdminPayoutRow[] = payouts.map((p) => {
    const lineItemAmount = asCents(p.lineItem?.amount) ?? sumCents();
    const feeShare = feeSharesByPayoutId.get(p.id) ?? sumCents();
    const invoice = p.campaign.invoices[0] ?? null;
    const currency = p.currency || p.campaign.currency || "EUR";

    let creatorCurrencyAmount: AdminPayoutRow["creatorCurrencyAmount"] = null;
    if (
      p.stripeTransferId &&
      p.creatorCurrencyAmount != null &&
      p.creatorCurrency &&
      p.creatorCurrency.toUpperCase() !== currency.toUpperCase()
    ) {
      creatorCurrencyAmount = {
        cents: asCents(p.creatorCurrencyAmount),
        currency: p.creatorCurrency,
        kind: "actual",
      };
    } else if (!p.stripeTransferId && p.lineItem?.creator?.currency) {
      const creatorCurrency = p.lineItem.creator.currency;
      const estimated = estimateInCreatorCurrency(
        lineItemAmount,
        currency,
        creatorCurrency,
        ratesByBase.get(currency.toUpperCase())?.[
          creatorCurrency.toUpperCase()
        ] ?? null,
      );
      if (estimated != null) {
        creatorCurrencyAmount = {
          cents: estimated,
          currency: creatorCurrency,
          kind: "estimate",
        };
      }
    }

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
        archivedAt: p.campaign.archivedAt,
        currency: p.campaign.currency,
        totalCents: sumCents(
          ...p.campaign.lineItems.map((li) => asCents(li.amount)),
          asCents(p.campaign.platformFeeAmount),
        ),
      },
      lineItemAmountCents: lineItemAmount,
      deliverable: p.lineItem?.deliverable ?? null,
      feeShareCents: feeShare,
      amountCents: sumCents(lineItemAmount, feeShare),
      creatorAmountCents: lineItemAmount,
      currency,
      creatorCurrencyAmount,
      invoice: invoice
        ? {
            statusKey: invoice.stripeInvoiceStatus ?? "draft",
            amountDueCents:
              asCents(invoice.stripeInvoiceAmountDue) ?? sumCents(),
            amountPaidCents:
              asCents(invoice.stripeInvoiceAmountPaid) ?? sumCents(),
            paidAt: invoice.stripeInvoicePaidAt,
            fundsAvailableAt: invoice.fundsAvailableAt,
            amountRefunded: asCents(invoice.amountRefunded),
            amountCredited: asCents(invoice.amountCredited),
          }
        : null,
      payout: {
        stripeTransferId: p.stripeTransferId,
        transferCreatedAt: p.stripeTransferCreatedAt,
        transferAmount: asCents(p.stripeTransferAmount),
        transferAmountReversed: asCents(p.transferAmountReversed),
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
