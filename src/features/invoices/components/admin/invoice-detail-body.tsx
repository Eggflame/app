import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Placeholder } from "@/components/shared/placeholder";
import type { toEnrichedInvoice } from "@/features/invoices/db";
import {
  type InvoiceDisplay,
  invoiceIsOverdue,
} from "@/features/invoices/display";
import type { EnrichedPayout } from "@/features/payouts/db";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";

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
  const overdue = invoiceIsOverdue(invoice.status, invoice.dueDate);
  const pendingPayouts = payouts.filter((p) => !p.stripeTransferId);
  const pendingTotal = pendingPayouts.reduce(
    (sum, p) => sum + (p.lineItem?.amount ?? 0),
    0,
  );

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
          <DetailRow label="Invoice">
            {invoice.invoiceNumber ? (
              <span className="font-mono text-xs">{invoice.invoiceNumber}</span>
            ) : (
              <Placeholder tone="muted" />
            )}
          </DetailRow>
          <DetailRow label="Created">
            <span>{formatDate(invoice.createdAt, { locale })}</span>
          </DetailRow>
          {invoice.dueDate && (
            <DetailRow label="Due">
              {overdue ? (
                <span className="font-medium text-destructive">
                  Overdue since {formatDate(invoice.dueDate, { locale })}
                </span>
              ) : (
                <span>{formatDate(invoice.dueDate, { locale })}</span>
              )}
            </DetailRow>
          )}
          {invoice.paidAt && (
            <DetailRow label="Paid">
              <span>{formatDateTime(invoice.paidAt, { locale })}</span>
            </DetailRow>
          )}
          {invoice.invoicePdf && (
            <DetailRow label="PDF">
              <CardLink href={invoice.invoicePdf}>Download PDF</CardLink>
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
            </tbody>
            <tfoot>
              <tr className="border-t">
                <td className="px-4 py-2.5 font-medium">Total</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                  {formatCurrency(
                    invoice.campaign.totalCents,
                    invoice.currency,
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </SectionShell>

      <SectionShell
        title="Creator payouts"
        description="Per-creator payouts released from this invoice."
      >
        {payouts.length === 0 ? (
          <div className="rounded-lg border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
            No payouts linked to this campaign.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="divide-y divide-border/60 rounded-lg border bg-card/50">
              {payouts.map((p) => {
                const released = Boolean(p.stripeTransferId);
                return (
                  <Link
                    key={p.id}
                    href={`/admin/payouts/${p.id}`}
                    className="flex items-center justify-between gap-4 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
                  >
                    <span className="font-medium">{p.creator.name}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums">
                        {formatCurrency(
                          p.lineItem?.amount ?? 0,
                          invoice.currency,
                        )}
                      </span>
                      <span className="text-muted-foreground">
                        {released ? "Released" : "Pending"}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
            {pendingPayouts.length > 0 && (
              <div className="flex items-center justify-between gap-4 px-1 text-xs text-muted-foreground">
                <span>
                  {pendingPayouts.length} pending ·{" "}
                  {formatCurrency(pendingTotal, invoice.currency)}
                </span>
                <Link
                  href={`/admin/payouts?campaign=${encodeURIComponent(invoice.campaign.name)}`}
                  className="hover:text-foreground hover:underline"
                >
                  Manage in Payouts
                </Link>
              </div>
            )}
          </div>
        )}
      </SectionShell>
    </div>
  );
}

function CardLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </a>
  );
}
