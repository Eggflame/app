// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EntityHeader } from "@/components/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import { TextLink } from "@/components/shared/text-link";
import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import { PayoutDetailBody } from "@/features/payouts/components/admin/payout-detail-body";
import { PayoutReleaseFooter } from "@/features/payouts/components/admin/payout-release-footer";
import { getPayoutById } from "@/features/payouts/db";
import { payoutDisplayStatus } from "@/features/payouts/display-status";
import {
  canReleaseBeforeInvoicePaid,
  isInvoiceRefundedOrCredited,
  releaseBlockers,
  storedInvoiceAdjustments,
} from "@/features/payouts/eligibility";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency, formatDate } from "@/lib/format";
import { convertBetweenCurrencies } from "@/lib/fx";
import { getLocale } from "@/lib/locale";
import { asCents, sumCents } from "@/lib/money";
import { whenObjectId } from "@/lib/object-id";

const loadPayout = cache(whenObjectId(getPayoutById));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const payout = await loadPayout(id);
  if (!payout) return { title: "Payouts" };
  const creatorName = payout.lineItem?.creator?.organization.name;
  return {
    title: `${creatorName ? `${creatorName}, ` : ""}${payout.campaign.name} · Payouts`,
  };
}

export default async function AdminPayoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const [payout, locale] = await Promise.all([loadPayout(id), getLocale()]);
  if (!payout) notFound();

  const storedInvoice = payout.campaign.invoices[0];
  const invoice = storedInvoice
    ? { ...storedInvoice, ...storedInvoiceAdjustments(storedInvoice) }
    : null;
  const creatorName =
    payout.lineItem?.creator?.organization.name ?? PLACEHOLDER_GLYPH;
  const creatorOrganizationId = payout.lineItem?.creator?.organizationId;
  const lineItemAmount = asCents(payout.lineItem?.amount) ?? sumCents();
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const status = payoutDisplayStatus({
    stripeTransferId: payout.stripeTransferId,
    invoiceStatus: invoice?.stripeInvoiceStatus,
    deliverableStatus: payout.lineItem?.deliverable?.status,
    invoiceAdjusted: isInvoiceRefundedOrCredited(invoice),
    transferAmount: asCents(payout.stripeTransferAmount),
    transferAmountReversed: asCents(payout.transferAmountReversed),
    campaign: payout.campaign,
  });

  const creatorCurrency = payout.lineItem?.creator?.currency ?? null;
  const creatorCurrencyEstimateCents =
    !released &&
    creatorCurrency &&
    creatorCurrency.toUpperCase() !== currency.toUpperCase()
      ? await convertBetweenCurrencies(
          lineItemAmount,
          currency,
          creatorCurrency,
        )
      : null;
  const creatorCurrencyEstimate =
    creatorCurrencyEstimateCents != null && creatorCurrency
      ? { cents: creatorCurrencyEstimateCents, currency: creatorCurrency }
      : null;

  const locked = isCampaignLocked(payout.campaign);
  const gateInput = {
    payout: { stripeTransferId: payout.stripeTransferId },
    invoice: invoice
      ? {
          stripeInvoiceStatus: invoice.stripeInvoiceStatus,
          fundsAvailableAt: invoice.fundsAvailableAt,
          amountRefunded: invoice.amountRefunded,
          amountCredited: invoice.amountCredited,
        }
      : null,
    deliverable: payout.lineItem?.deliverable ?? null,
    lineItem: { amount: lineItemAmount },
  };
  const blockers = locked
    ? [lockedReleaseMessage(payout.campaign)]
    : releaseBlockers(gateInput);
  const releasableBeforePaid =
    !locked && canReleaseBeforeInvoicePaid({ ...gateInput, currency });

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={creatorName} />

      <EntityHeader
        name={creatorName}
        nameHref={
          creatorOrganizationId
            ? `/admin/creators/${creatorOrganizationId}`
            : undefined
        }
        status={status}
        statusKind="payout"
        fact={
          <TextLink
            href={`/admin/campaigns/${payout.campaign.id}`}
            className="hover:text-foreground"
          >
            {payout.campaign.name}
          </TextLink>
        }
        createdAt={formatDate(payout.createdAt, { locale })}
      />

      <PayoutDetailBody
        payout={payout}
        locale={locale}
        creatorCurrencyEstimate={creatorCurrencyEstimate}
      />

      {!released && (
        <PayoutReleaseFooter
          blockers={blockers}
          payoutId={payout.id}
          creatorName={creatorName}
          amountFormatted={formatCurrency(lineItemAmount, currency)}
          releasableBeforePaid={releasableBeforePaid}
        />
      )}
    </div>
  );
}
