import Link from "next/link";
import { notFound } from "next/navigation";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { PayoutDetailBody } from "@/features/payouts/components/admin/payout-detail-body";
import { PayoutReleaseFooter } from "@/features/payouts/components/admin/payout-release-footer";
import { getPayoutById } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency, formatDate } from "@/lib/format";
import { getLocale } from "@/lib/locale";

export default async function AdminPayoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const [payout, locale] = await Promise.all([getPayoutById(id), getLocale()]);
  if (!payout) notFound();

  const invoice = payout.campaign.invoices[0] ?? null;
  const creatorName = payout.lineItem?.creator?.organization.name ?? "—";
  const lineItemAmount = payout.lineItem?.amount ?? 0;
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const invoicePaid = invoice?.stripeInvoiceStatus === "paid";
  const status = released
    ? "released"
    : invoicePaid
      ? "pending"
      : "awaiting_payment";

  const gate = releasablePayoutGate({
    payout: { stripeTransferId: payout.stripeTransferId },
    invoice: invoice
      ? { stripeInvoiceStatus: invoice.stripeInvoiceStatus }
      : null,
    deliverable: payout.lineItem?.deliverable ?? null,
    lineItem: { amount: lineItemAmount },
  });

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={creatorName} />

      <DetailHeader
        name={creatorName}
        status={status}
        subtitle={
          <>
            <Link
              href={`/admin/campaigns/${payout.campaign.id}`}
              className="hover:text-foreground hover:underline"
            >
              {payout.campaign.name}
            </Link>
            <span className="text-muted-foreground">·</span>
            <span>{payout.campaign.brand.organization.name}</span>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(payout.createdAt, { locale })}</span>
          </>
        }
      />

      <PayoutDetailBody payout={payout} locale={locale} />

      {!released && (
        <PayoutReleaseFooter
          gate={gate}
          payoutId={payout.id}
          creatorName={creatorName}
          amountFormatted={formatCurrency(lineItemAmount, currency)}
          invoicePaid={invoicePaid}
        />
      )}
    </div>
  );
}
