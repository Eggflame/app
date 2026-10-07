import type {
  CampaignStatus,
  DeliverableStatus,
} from "@/generated/prisma/client";

export type WorkStatus =
  | { kind: "pending" }
  | { kind: "processing" }
  | { kind: "paid"; paidAt: Date; invoicePdf: string | null };

export interface WorkStatusFacts {
  campaign: { status: CampaignStatus };
  deliverable: { status: DeliverableStatus } | null;
  payouts: {
    stripeTransferId: string | null;
    stripeTransferCreatedAt: Date | null;
    createdAt: Date;
    selfBilledInvoice: { stripeInvoicePdf: string | null } | null;
  }[];
}

const HIDDEN_CAMPAIGN_STATUSES: readonly CampaignStatus[] = [
  "draft",
  "cancelled",
];

export function isVisibleWork(item: Pick<WorkStatusFacts, "campaign">) {
  return !HIDDEN_CAMPAIGN_STATUSES.includes(item.campaign.status);
}

export function deriveWorkStatus(item: WorkStatusFacts): WorkStatus {
  const transfer = item.payouts.find((payout) => payout.stripeTransferId);
  if (transfer) {
    return {
      kind: "paid",
      paidAt: transfer.stripeTransferCreatedAt ?? transfer.createdAt,
      invoicePdf: transfer.selfBilledInvoice?.stripeInvoicePdf ?? null,
    };
  }
  if (item.deliverable?.status === "approved") return { kind: "processing" };
  return { kind: "pending" };
}

export function deriveVisibleWork<T extends WorkStatusFacts>(items: T[]) {
  return items
    .filter(isVisibleWork)
    .map((item) => ({ item, status: deriveWorkStatus(item) }));
}
