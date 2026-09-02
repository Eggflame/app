import type { CampaignStatus } from "@/features/campaigns/status";
import type { InvoiceSummary, SettlementRow } from "./types";

export type LifecycleStageKey =
  | "activated"
  | "invoice-sent"
  | "invoice-paid"
  | "settled";

/** `stopped` marks where a cancelled campaign left the happy path. */
export type LifecycleStageState = "done" | "current" | "pending" | "stopped";

export type LifecycleStage = {
  key: LifecycleStageKey;
  label: string;
  state: LifecycleStageState;
  /** Share of the stage that is complete, 0 to 1. Binary stages are 0 or 1. */
  fraction: number;
  /** Progress lines for the tooltip, empty for binary stages. */
  details: string[];
};

const LABELS: Record<LifecycleStageKey, string> = {
  activated: "Activated",
  "invoice-sent": "Invoice sent",
  "invoice-paid": "Invoice paid",
  settled: "Settled",
};

/**
 * The bar only shows the money spine, which is strictly ordered: releases are
 * gated on the paid invoice, so the one fractional stage is always the last.
 * Sign-off runs on its own clock and lives in the settled stage's details.
 */
export function deriveLifecycleStages({
  campaignStatus,
  invoice,
  rows,
}: {
  campaignStatus: CampaignStatus;
  invoice: InvoiceSummary | null;
  rows: SettlementRow[];
}): LifecycleStage[] {
  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;
  const approved = rows.filter(
    (r) => r.deliverable?.status === "approved",
  ).length;
  const paidOut = rows.filter((r) => r.payout?.transferId).length;
  const settledFraction = rows.length === 0 ? 0 : paidOut / rows.length;

  const fractions: Record<LifecycleStageKey, number> = {
    activated: campaignStatus === "draft" ? 0 : 1,
    "invoice-sent": invoice != null && invoiceStatus !== "draft" ? 1 : 0,
    "invoice-paid": invoiceStatus === "paid" ? 1 : 0,
    settled: settledFraction,
  };

  const keys = Object.keys(LABELS) as LifecycleStageKey[];
  const firstOpen = keys.find((key) => fractions[key] < 1);

  return keys.map((key) => ({
    key,
    label: LABELS[key],
    state:
      fractions[key] === 1
        ? "done"
        : key === firstOpen
          ? campaignStatus === "cancelled"
            ? "stopped"
            : "current"
          : "pending",
    fraction: fractions[key],
    details:
      key === "settled"
        ? [
            `${approved} of ${rows.length} approved`,
            `${paidOut} of ${rows.length} paid out`,
          ]
        : [],
  }));
}
