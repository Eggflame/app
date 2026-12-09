import {
  invoiceIncludesVat,
  NL_VAT_INCLUSIVE_LABEL,
} from "@/features/campaigns/invoice-totals";
import type { CampaignStatus } from "@/features/campaigns/status";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Cents } from "@/lib/money";
import { isRowPayoutReleased } from "./row-status";
import type { InvoiceSummary, SettlementRow } from "./types";

export type LifecycleStageKey =
  | "activated"
  | "invoice-sent"
  | "invoice-paid"
  | "settled";

/**
 * `waiting` is a current stage that is on someone else's clock (the brand
 * paying), `stopped` marks where a cancelled campaign left the happy path.
 */
export type LifecycleStageState =
  | "done"
  | "current"
  | "waiting"
  | "pending"
  | "stopped";

export type LifecycleStage = {
  key: LifecycleStageKey;
  label: string;
  state: LifecycleStageState;
  /** Share of the stage that is complete, 0 to 1. Binary stages are 0 or 1. */
  fraction: number;
  /** One line under the label: the date, amount or count that describes the stage. */
  caption: string;
};

const LABELS: Record<LifecycleStageKey, string> = {
  activated: "Activated",
  "invoice-sent": "Invoice sent",
  "invoice-paid": "Invoice paid",
  settled: "Payouts released",
};

/**
 * The bar only shows the money spine, which is strictly ordered: releases are
 * gated on the paid invoice, so the one fractional stage is always the last.
 * Sign-off runs on its own clock and stays out of the timeline.
 */
export function deriveLifecycleStages({
  campaignStatus,
  brandName,
  activatedAt,
  invoice,
  invoiceTotal,
  rows,
  locale,
}: {
  campaignStatus: CampaignStatus;
  brandName: string;
  activatedAt: Date | null;
  invoice: InvoiceSummary | null;
  invoiceTotal: Cents;
  rows: SettlementRow[];
  locale?: string;
}): LifecycleStage[] {
  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;
  const invoiceSent = invoice != null && invoiceStatus !== "draft";
  const invoicePaid = invoiceStatus === "paid";
  const paidOut = rows.filter(isRowPayoutReleased).length;
  const settledFraction = rows.length === 0 ? 0 : paidOut / rows.length;

  const fractions: Record<LifecycleStageKey, number> = {
    activated: campaignStatus === "draft" ? 0 : 1,
    "invoice-sent": invoiceSent ? 1 : 0,
    "invoice-paid": invoicePaid ? 1 : 0,
    settled: settledFraction,
  };

  const keys = Object.keys(LABELS) as LifecycleStageKey[];
  const firstOpen = keys.find((key) => fractions[key] < 1);

  const states = Object.fromEntries(
    keys.map((key) => [
      key,
      fractions[key] === 1
        ? "done"
        : key === firstOpen
          ? campaignStatus === "cancelled"
            ? "stopped"
            : key === "invoice-paid" && invoiceStatus === "open"
              ? "waiting"
              : "current"
          : "pending",
    ]),
  ) as Record<LifecycleStageKey, LifecycleStageState>;

  const activationDate = activatedAt ?? invoice?.createdAt ?? null;
  const captions: Record<LifecycleStageKey, string> = {
    activated: activationDate ? formatDate(activationDate, { locale }) : "",
    "invoice-sent": !invoice
      ? "Not created yet"
      : invoiceStatus === "draft"
        ? "Draft in Stripe"
        : [
            formatCurrency(invoiceTotal, invoice.currency),
            invoiceIncludesVat(invoice) ? NL_VAT_INCLUSIVE_LABEL : null,
            !invoicePaid &&
            campaignStatus !== "cancelled" &&
            invoice.stripeInvoiceDueDate
              ? `due ${formatDate(invoice.stripeInvoiceDueDate, { locale })}`
              : null,
          ]
            .filter(Boolean)
            .join(" · "),
    "invoice-paid": invoicePaid
      ? invoice?.stripeInvoicePaidAt
        ? formatDate(invoice.stripeInvoicePaidAt, { locale })
        : "Paid"
      : states["invoice-paid"] === "waiting"
        ? `Waiting on ${brandName}`
        : states["invoice-paid"] === "current"
          ? `Invoice ${invoiceStatus}`
          : "",
    settled: `${paidOut} of ${rows.length}`,
  };

  return keys.map((key) => ({
    key,
    label: LABELS[key],
    state: states[key],
    fraction: fractions[key],
    caption: states[key] === "stopped" ? "Cancelled here" : captions[key],
  }));
}
