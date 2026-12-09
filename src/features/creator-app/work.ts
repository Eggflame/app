import type {
  getCreatorWorkItems,
  getReleasedPayouts,
} from "@/features/creator-app/db";
import {
  deriveVisibleWork,
  type WorkStatus,
} from "@/features/creator-app/work-status";
import { isDeliverableOverdue } from "@/features/deliverables/deadline";
import { asCents, type Cents, sumCents } from "@/lib/money";

type WorkItem = Awaited<ReturnType<typeof getCreatorWorkItems>>[number];
type ReleasedPayout = Awaited<ReturnType<typeof getReleasedPayouts>>[number];

export interface Money {
  amount: Cents;
  currency: string;
}

export interface WorkRow {
  id: string;
  campaignName: string;
  brandName: string;
  deliverable: string;
  deadline: Date | null;
  isOverdue: boolean;
  amount: Money;
  status: WorkStatus;
}

export interface PayoutRow {
  id: string;
  paidAt: Date;
  campaignName: string;
  brandName: string;
  amount: Money;
  invoicePdf: string | null;
}

export interface WorkSummary {
  inProgress: { count: number; totals: Money[] };
  paidOut: { count: number; totals: Money[] };
}

export function toWorkRows(
  items: WorkItem[],
  today: Date = new Date(),
): WorkRow[] {
  return deriveVisibleWork(items).map(({ item, status }) => ({
    id: item.id,
    campaignName: item.campaign.name,
    brandName: item.campaign.brand.organization.name,
    deliverable: item.deliverable?.description ?? item.description,
    deadline: item.deliverable?.deadline ?? null,
    isOverdue: item.deliverable
      ? isDeliverableOverdue(item.deliverable, today)
      : false,
    amount: { amount: asCents(item.amount), currency: item.campaign.currency },
    status,
  }));
}

export function toPayoutRows(payouts: ReleasedPayout[]): PayoutRow[] {
  return payouts
    .map((payout) => ({
      id: payout.id,
      paidAt: payout.stripeTransferCreatedAt ?? payout.createdAt,
      campaignName: payout.campaign.name,
      brandName: payout.campaign.brand.organization.name,
      amount: {
        amount:
          asCents(payout.creatorCurrencyAmount) ??
          asCents(payout.stripeTransferAmount) ??
          asCents(payout.lineItem?.amount) ??
          sumCents(),
        currency:
          payout.creatorCurrency ??
          payout.stripeTransferCurrency ??
          payout.currency,
      },
      invoicePdf: payout.selfBilledInvoice?.stripeInvoicePdf ?? null,
    }))
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
}

export function sumByCurrency(amounts: Money[]): Money[] {
  const totals = new Map<string, Cents>();
  for (const { amount, currency } of amounts) {
    const code = currency.toUpperCase();
    totals.set(code, sumCents(totals.get(code) ?? sumCents(), amount));
  }
  return [...totals].map(([currency, amount]) => ({ amount, currency }));
}

export function paidThisYear(rows: PayoutRow[], now: Date) {
  return rows.filter(
    (row) => row.paidAt.getUTCFullYear() === now.getUTCFullYear(),
  );
}

export function summarizeWork(
  workRows: WorkRow[],
  payoutRows: PayoutRow[],
  now: Date,
): WorkSummary {
  const awaiting = workRows.filter((row) => row.status.kind !== "paid");
  const paid = paidThisYear(payoutRows, now);
  return {
    inProgress: {
      count: awaiting.length,
      totals: sumByCurrency(awaiting.map((row) => row.amount)),
    },
    paidOut: {
      count: paid.length,
      totals: sumByCurrency(paid.map((row) => row.amount)),
    },
  };
}
