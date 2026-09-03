import { ArrowUpRight, FileText } from "lucide-react";
import Link from "next/link";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { stripeDashboardUrl } from "@/config/stripe";
import type { CampaignStatus } from "@/features/campaigns/status";
import { formatCurrency, formatDate } from "@/lib/format";
import { CampaignBriefNotesForm } from "./campaign-brief-notes-form";
import { CancelCampaignSection } from "./cancel-campaign-section";

export type CampaignInvoiceHistoryEntry = {
  id: string;
  stripeInvoiceId: string;
  stripeInvoiceNumber: string | null;
  stripeInvoiceStatus: string | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceAmountPaid: number | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceVoidedAt: Date | null;
  stripeInvoiceDueDate: Date | null;
  currency: string;
  createdAt: Date;
};

export function CampaignSettings({
  campaignId,
  brandId,
  status,
  currency,
  referenceId,
  paymentTerms,
  activatedAt,
  completedAt,
  brief,
  internalNotes,
  brand,
  invoices,
  locale,
}: {
  campaignId: string;
  brandId: string;
  status: CampaignStatus;
  currency: string;
  referenceId: string | null;
  paymentTerms: number;
  activatedAt: Date | null;
  completedAt: Date | null;
  brief: string | null;
  internalNotes: string | null;
  brand: { organizationId: string; name: string };
  invoices: CampaignInvoiceHistoryEntry[];
  locale: string;
}) {
  return (
    <div className="space-y-10">
      <CampaignBriefNotesForm
        campaignId={campaignId}
        brandId={brandId}
        brief={brief}
        internalNotes={internalNotes}
      />

      <SectionShell
        title="Campaign facts"
        description="Set at activation and fixed from then on."
      >
        <dl className="divide-y rounded-lg border text-sm">
          <DetailRow label="Brand">
            <Link
              href={`/admin/brands/${brand.organizationId}`}
              className="underline-offset-4 hover:underline"
            >
              {brand.name}
            </Link>
          </DetailRow>
          <DetailRow label="Currency">{currency.toUpperCase()}</DetailRow>
          <DetailRow label="Reference ID">
            {referenceId ? (
              <span className="font-mono text-xs">{referenceId}</span>
            ) : (
              <span className="text-muted-foreground">Not set</span>
            )}
          </DetailRow>
          <DetailRow label="Payment terms">{paymentTerms} days</DetailRow>
          <DetailRow label="Activated">
            {activatedAt ? (
              formatDate(activatedAt, { locale })
            ) : (
              <span className="text-muted-foreground">Not activated</span>
            )}
          </DetailRow>
          <DetailRow label="Completed">
            {completedAt ? (
              formatDate(completedAt, { locale })
            ) : (
              <span className="text-muted-foreground">Not completed</span>
            )}
          </DetailRow>
        </dl>
      </SectionShell>

      <SectionShell
        title="Invoice history"
        description="Every invoice raised for this campaign, voided ones included."
      >
        {invoices.length === 0 ? (
          <EmptyState
            variant="panel"
            icon={FileText}
            message="No invoice has been raised yet"
          />
        ) : (
          <ul className="divide-y rounded-lg border">
            {invoices.map((invoice) => (
              <InvoiceHistoryRow
                key={invoice.id}
                invoice={invoice}
                locale={locale}
              />
            ))}
          </ul>
        )}
      </SectionShell>

      {status === "active" && <CancelCampaignSection campaignId={campaignId} />}
    </div>
  );
}

function InvoiceHistoryRow({
  invoice,
  locale,
}: {
  invoice: CampaignInvoiceHistoryEntry;
  locale: string;
}) {
  const amount = invoice.stripeInvoicePaidAt
    ? invoice.stripeInvoiceAmountPaid
    : invoice.stripeInvoiceAmountDue;

  const dates = [
    `Created ${formatDate(invoice.createdAt, { locale })}`,
    invoice.stripeInvoicePaidAt &&
      `paid ${formatDate(invoice.stripeInvoicePaidAt, { locale })}`,
    invoice.stripeInvoiceVoidedAt &&
      `voided ${formatDate(invoice.stripeInvoiceVoidedAt, { locale })}`,
    !invoice.stripeInvoicePaidAt &&
      !invoice.stripeInvoiceVoidedAt &&
      invoice.stripeInvoiceDueDate &&
      `due ${formatDate(invoice.stripeInvoiceDueDate, { locale })}`,
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-0 min-w-0 flex-1">
        <Link
          href={`/admin/invoices/${invoice.id}`}
          className="block truncate text-sm font-medium underline-offset-4 hover:underline"
        >
          {invoice.stripeInvoiceNumber ?? "Draft invoice"}
        </Link>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {dates.join(" · ")}
        </span>
      </span>
      {invoice.stripeInvoiceStatus && (
        <StatusBadge status={invoice.stripeInvoiceStatus} />
      )}
      <span className="w-28 shrink-0 text-right font-mono text-sm tabular-nums">
        {amount != null ? formatCurrency(amount, invoice.currency) : "-"}
      </span>
      <a
        href={stripeDashboardUrl(`invoices/${invoice.stripeInvoiceId}`)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${invoice.stripeInvoiceNumber ?? "the draft invoice"} in Stripe`}
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        <ArrowUpRight className="size-4" />
      </a>
    </li>
  );
}
