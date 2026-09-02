import type { CampaignStatus } from "@/features/campaigns/status";
import type { InvoiceSummary, SettlementRow } from "./types";

export type LifecycleStageKey =
  | "activated"
  | "invoice-sent"
  | "invoice-paid"
  | "deliverables-approved"
  | "payouts-released";

/** `stopped` marks where a cancelled campaign left the happy path. */
export type LifecycleStageState = "done" | "current" | "pending" | "stopped";

export type LifecycleStage = {
  key: LifecycleStageKey;
  label: string;
  state: LifecycleStageState;
  fact: string | null;
};

const LABELS: Record<LifecycleStageKey, string> = {
  activated: "Activated",
  "invoice-sent": "Invoice sent",
  "invoice-paid": "Invoice paid",
  "deliverables-approved": "Deliverables approved",
  "payouts-released": "Payouts released",
};

/**
 * Each stage is judged on its own facts rather than on the stage before it,
 * because sign-off and payment run independently: a campaign can have every
 * deliverable approved while the invoice is still open, and vice versa. The
 * earliest stage that is not done is the one still in play, so it becomes
 * `current` (or `stopped` on a cancelled campaign, which is where it halted).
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
  const released = rows.filter((r) => r.payout?.transferId).length;

  const done: Record<LifecycleStageKey, boolean> = {
    activated: campaignStatus !== "draft",
    "invoice-sent": invoice != null && invoiceStatus !== "draft",
    "invoice-paid": invoiceStatus === "paid",
    "deliverables-approved": rows.length > 0 && approved === rows.length,
    "payouts-released": rows.length > 0 && released === rows.length,
  };

  const facts: Record<LifecycleStageKey, string | null> = {
    activated: null,
    "invoice-sent": null,
    "invoice-paid": null,
    "deliverables-approved": done["deliverables-approved"]
      ? null
      : `${approved} of ${rows.length}`,
    "payouts-released": done["payouts-released"]
      ? null
      : `${released} of ${rows.length}`,
  };

  const keys = Object.keys(LABELS) as LifecycleStageKey[];
  const firstOpen = keys.find((key) => !done[key]);

  return keys.map((key) => ({
    key,
    label: LABELS[key],
    state: done[key]
      ? "done"
      : key === firstOpen
        ? campaignStatus === "cancelled"
          ? "stopped"
          : "current"
        : "pending",
    fact: facts[key],
  }));
}
