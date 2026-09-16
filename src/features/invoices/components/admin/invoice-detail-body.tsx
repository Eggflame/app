import Link from "next/link";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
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
import { formatCurrency } from "@/lib/format";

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
  const releasedPayouts = payouts.filter((p) => p.stripeTransferId).length;
  const hasVat = invoiceIncludesVat({ stripeInvoiceTax: invoice.taxCents });

  return (
    <div className="space-y-8">
      <SectionShell
        title="Invoice"
        description={
          invoice.description || "Issued to the brand for this campaign."
        }
      >
        <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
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
              <span className="font-mono text-xs">{invoice.invoiceNumber}</span>
            </DetailRow>
          )}
          {datesLine && (
            <DetailRow label="Dates">
              <span>{datesLine}</span>
            </DetailRow>
          )}
        </dl>

        <div className="overflow-hidden rounded-lg border bg-card/50">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border/60">
              {invoice.lineItems.map((li) => (
                <tr key={li.id}>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-col leading-tight">
                      <span className="font-medium">{li.creatorName}</span>
                      <span className="text-xs text-muted-foreground">
                        {li.description}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatCurrency(li.amountCents, invoice.currency)}
                  </td>
                </tr>
              ))}
              {invoice.campaign.creatorVatCents > 0 && (
                <tr>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    Creator VAT
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    {formatCurrency(
                      invoice.campaign.creatorVatCents,
                      invoice.currency,
                    )}
                  </td>
                </tr>
              )}
              <tr>
                <td className="px-4 py-2.5 text-muted-foreground">
                  Platform fee
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                  {formatCurrency(
                    invoice.campaign.platformFeeCents,
                    invoice.currency,
                  )}
                </td>
              </tr>
              {hasVat && (
                <tr>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    VAT {NL_VAT_RATE_PERCENT}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    {formatCurrency(invoice.taxCents ?? 0, invoice.currency)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t">
                <td className="px-4 py-2.5 font-medium">Total</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                  {formatCurrency(
                    hasVat ? invoice.amountDue : invoice.campaign.totalCents,
                    invoice.currency,
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {payouts.length > 0 && (
          <div className="flex justify-end px-1 text-xs text-muted-foreground">
            <Link
              href={`/admin/campaigns/${invoice.campaign.id}`}
              className="hover:text-foreground hover:underline"
            >
              {payouts.length} {payouts.length === 1 ? "payout" : "payouts"},{" "}
              {releasedPayouts} released
            </Link>
          </div>
        )}
      </SectionShell>
    </div>
  );
}
