import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import { TextLink } from "@/components/shared/text-link";
import {
  invoiceIncludesVat,
  NL_VAT_RATE_PERCENT,
} from "@/features/campaigns/invoice-totals";
import type { toEnrichedInvoice } from "@/features/invoices/db";
import {
  type InvoiceDisplay,
  invoiceDatesLine,
} from "@/features/invoices/display";
import type { EnrichedPayout } from "@/features/payouts/db";
import { countReleasedPayouts } from "@/features/payouts/transfer-state";
import { formatCurrency } from "@/lib/format";
import { sumCents } from "@/lib/money";

type EnrichedInvoice = Awaited<ReturnType<typeof toEnrichedInvoice>>;

export function InvoiceDetailBody({
  invoice,
  display,
  payouts,
  locale,
}: {
  invoice: EnrichedInvoice;
  display: InvoiceDisplay;
  payouts: EnrichedPayout[];
  locale: string;
}) {
  const datesLine = invoiceDatesLine(
    {
      status: invoice.status,
      createdAt: invoice.createdAt,
      dueDate: invoice.dueDate,
      paidAt: invoice.paidAt,
    },
    locale,
  );
  const releasedPayouts = countReleasedPayouts(payouts);
  const hasVat = invoiceIncludesVat({ stripeInvoiceTax: invoice.taxCents });

  return (
    <div className="space-y-8">
      <SectionShell
        title="Invoice"
        description={
          invoice.description || "Issued to the brand for this campaign."
        }
      >
        <div className="max-w-xl space-y-4">
          <dl className="divide-y divide-border text-sm">
            <DetailRow label="Amount">
              <div className="flex flex-col items-end leading-tight">
                <span
                  className={
                    display.isMoneyPrimary
                      ? "font-mono tabular-nums font-medium"
                      : "font-medium"
                  }
                >
                  {display.primary}
                </span>
                {display.secondary && (
                  <span className="text-xs text-muted-foreground">
                    {display.secondary}
                  </span>
                )}
              </div>
            </DetailRow>
            {invoice.invoiceNumber && (
              <DetailRow label="Number">
                <span className="font-mono text-xs">
                  {invoice.invoiceNumber}
                </span>
              </DetailRow>
            )}
            {datesLine && (
              <DetailRow label="Dates">
                <span>{datesLine}</span>
              </DetailRow>
            )}
          </dl>

          <div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {invoice.lineItems.map((li) => (
                  <tr key={li.id}>
                    <td className="py-2.5">
                      <div className="flex flex-col leading-tight">
                        <span className="font-medium">{li.creatorName}</span>
                        <span className="text-xs text-muted-foreground">
                          {li.description}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(li.amountCents, invoice.currency)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="py-2.5 text-muted-foreground">Platform fee</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    {formatCurrency(
                      invoice.campaign.platformFeeCents,
                      invoice.currency,
                    )}
                  </td>
                </tr>
                {hasVat && (
                  <tr>
                    <td className="py-2.5 text-muted-foreground">
                      VAT {NL_VAT_RATE_PERCENT}%
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                      {formatCurrency(
                        invoice.taxCents ?? sumCents(),
                        invoice.currency,
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t">
                  <td className="py-2.5 font-medium">Total</td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                    {hasVat && invoice.amountDue === null
                      ? PLACEHOLDER_GLYPH
                      : formatCurrency(
                          hasVat
                            ? (invoice.amountDue ?? sumCents())
                            : invoice.campaign.totalCents,
                          invoice.currency,
                        )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {payouts.length > 0 && (
            <div className="flex justify-end text-xs text-muted-foreground">
              <TextLink
                href={`/admin/campaigns/${invoice.campaign.id}`}
                className="hover:text-foreground"
              >
                {payouts.length} {payouts.length === 1 ? "payout" : "payouts"},{" "}
                {releasedPayouts} released
              </TextLink>
            </div>
          )}
        </div>
      </SectionShell>
    </div>
  );
}
