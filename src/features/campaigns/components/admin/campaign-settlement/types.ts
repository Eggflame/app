import type { ReactNode } from "react";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { DeliverableStatus } from "@/features/deliverables/status";
import type { TrackedLinkSummary } from "@/features/deliverables/tracked-link";
import type { DeliverableClicks } from "@/features/deliverables/tracked-link-clicks";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { Cents } from "@/lib/money";

export type InvoiceSummary = {
  id: string;
  stripeInvoiceStatus: string | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceDueDate: Date | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceTax: number | null;
  stripeDashboardUrl: string;
  currency: string;
  createdAt: Date;
  /** When the paid invoice's funds land on the platform balance; null when there is nothing to wait for. */
  fundsAvailableAt: Date | null;
  amountRefunded: number | null;
  amountCredited: number | null;
};

/** One settlement row = one line item with its deliverable and payout. */
export type SettlementRow = {
  lineItemId: string;
  /** Deliverable brief (falls back to the line item description pre-activation). */
  brief: string;
  createdAt?: Date;
  amountCents: Cents;
  vatTreatment: VatTreatment;
  /** Estimate in creator currency; null when same currency or rate unavailable. */
  estimatedCents: number | null;
  /** Organization id — admin creator detail routes are keyed by it. */
  creatorOrganizationId: string;
  creatorName: string;
  creatorCurrency: string;
  payoutMode: "auto" | "manual";
  deliverable: {
    id: string;
    status: DeliverableStatus;
    deadline?: Date | null;
    overdue?: boolean;
  } | null;
  /** The deliverable's one short link; null means "not tracked", not "zero clicks". */
  trackedLink: TrackedLinkSummary | null;
  clicks: DeliverableClicks;
  payout: {
    id: string;
    transferId: string | null;
    transferUrl: string | null;
    transferAmount: number | null;
    transferAmountReversed: number | null;
    transferCurrency: string | null;
    selfBilling: "pending" | "issued" | "failed";
    selfBilledUrl: string | null;
    selfBilledNumber: string | null;
  } | null;
  /** Result of `releasablePayoutGate`, computed server-side against the invoice at fetch time. */
  eligible: boolean;
  /** Result of `canReleaseBeforeInvoicePaid`: the admin may release on the open invoice after a warning. */
  releasableBeforePaid: boolean;
  /** Whether the brand invoice was paid; used for dialog copy. */
  invoicePaid: boolean;
  invoiceAdjusted: boolean;
  /** When the paid invoice's funds land on the platform balance; null when there is nothing to wait for. */
  fundsAvailableAt: Date | null;
  campaignCancelled: boolean;
};

/** A voided invoice shown in the "Previous invoices" list under the current one. */
export type PreviousInvoiceSummary = {
  id: string;
  stripeInvoiceNumber: string | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceVoidedAt: Date | null;
  currency: string;
};

export type ActivityEvent = {
  id: string;
  at: Date;
  label: ReactNode;
  action?: { label: string; href: string };
  copy?: { text: string; label: string };
};

export type CampaignSummary = {
  id: string;
  name: string;
  status: CampaignStatus;
  currency: string;
  brandId: string;
  platformFeeAmount: number;
};
