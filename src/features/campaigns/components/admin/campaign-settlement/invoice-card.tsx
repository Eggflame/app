import { ArrowUpRight, FileText } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import type { InvoiceSummary } from "@/features/campaigns/components/admin/campaign-lifecycle/types";
import { formatCurrency } from "@/lib/format";
import { EmptyCard } from "./empty-card";
import { SectionLabel } from "./section-label";

export function InvoiceCard({
  invoice,
  campaignCurrency,
  subtotalCents,
  platformFeeCents,
  brandName,
  referenceId,
}: {
  invoice: InvoiceSummary;
  campaignCurrency: string;
  subtotalCents: number;
  platformFeeCents: number;
  brandName: string;
  referenceId: string | null;
}) {
  const campaignTotal = subtotalCents + platformFeeCents;
  const total =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? invoice.stripeInvoiceAmountDue
      : campaignTotal;
  const currency = invoice?.currency ?? campaignCurrency;

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Money in · buyer invoice</SectionLabel>
        <span className="text-xs text-muted-foreground">
          One invoice to {brandName}
        </span>
      </div>

      {invoice ? (
        <div className="mt-3 rounded-xl border p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Buyer invoice</span>
                {invoice.stripeInvoiceStatus && (
                  <StatusBadge status={invoice.stripeInvoiceStatus} />
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {referenceId ? `PO ${referenceId} · ` : ""}Stripe Invoicing
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {formatCurrency(total, currency)}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Subtotal {formatCurrency(subtotalCents, campaignCurrency)}
                {platformFeeCents > 0 && (
                  <>
                    {" "}
                    + fee {formatCurrency(platformFeeCents, campaignCurrency)}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-4 border-t pt-3">
            {invoice.stripeInvoiceHostedUrl && (
              <InvoiceLink href={invoice.stripeInvoiceHostedUrl}>
                View invoice
              </InvoiceLink>
            )}
            <InvoiceLink href={invoice.stripeDashboardUrl}>
              View in Stripe
            </InvoiceLink>
          </div>
        </div>
      ) : (
        <EmptyCard
          icon={FileText}
          title="No buyer invoice yet"
          hint="Created automatically when the campaign is activated."
        />
      )}
    </section>
  );
}

function InvoiceLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </Link>
  );
}
