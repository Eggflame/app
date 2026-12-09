import { asCents, type Cents, sumCents } from "@/lib/money";

export type BrandInvoiceStatus = "overdue" | "open" | "paid" | "uncollectible";

export interface BrandInvoiceSource {
  id: string;
  currency: string;
  stripeInvoiceNumber: string | null;
  stripeInvoiceStatus: string | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceDueDate: Date | null;
  stripeInvoiceFinalizedAt: Date | null;
  stripeInvoiceHostedUrl: string | null;
  campaign: { id: string; name: string };
}

export interface BrandInvoiceRow {
  id: string;
  number: string | null;
  campaignId: string;
  campaignName: string;
  issuedAt: Date | null;
  dueDate: Date | null;
  status: BrandInvoiceStatus;
  isOverdue: boolean;
  isUnpaid: boolean;
  amountDueCents: Cents;
  currency: string;
  hostedUrl: string | null;
}

export interface UnpaidCurrencyTotal {
  currency: string;
  totalCents: Cents;
}

export function utcDayStartMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function isBrandInvoiceOverdue(
  status: string | null,
  dueDate: Date | null,
  now: Date = new Date(),
): boolean {
  return (
    status === "open" &&
    dueDate !== null &&
    utcDayStartMs(dueDate) < utcDayStartMs(now)
  );
}

export function brandInvoiceDisplayStatus(
  status: string | null,
  dueDate: Date | null,
  now: Date = new Date(),
): BrandInvoiceStatus {
  if (isBrandInvoiceOverdue(status, dueDate, now)) return "overdue";
  if (status === "paid" || status === "uncollectible") return status;
  return "open";
}

export function toBrandInvoiceRow(
  source: BrandInvoiceSource,
  now: Date = new Date(),
): BrandInvoiceRow {
  const isOverdue = isBrandInvoiceOverdue(
    source.stripeInvoiceStatus,
    source.stripeInvoiceDueDate,
    now,
  );
  const status = brandInvoiceDisplayStatus(
    source.stripeInvoiceStatus,
    source.stripeInvoiceDueDate,
    now,
  );
  return {
    id: source.id,
    number: source.stripeInvoiceNumber,
    campaignId: source.campaign.id,
    campaignName: source.campaign.name,
    issuedAt: source.stripeInvoiceFinalizedAt,
    dueDate: source.stripeInvoiceDueDate,
    status,
    isOverdue,
    isUnpaid: source.stripeInvoiceStatus === "open",
    amountDueCents: asCents(source.stripeInvoiceAmountDue ?? 0),
    currency: source.currency.toUpperCase(),
    hostedUrl: source.stripeInvoiceHostedUrl,
  };
}

export function toBrandInvoiceRows(
  sources: BrandInvoiceSource[],
  now: Date = new Date(),
): BrandInvoiceRow[] {
  return sources.map((source) => toBrandInvoiceRow(source, now));
}

export function summarizeUnpaidInvoices(
  rows: Pick<BrandInvoiceRow, "isUnpaid" | "amountDueCents" | "currency">[],
): UnpaidCurrencyTotal[] {
  const totals = new Map<string, Cents>();
  for (const row of rows) {
    if (!row.isUnpaid) continue;
    const code = row.currency.toUpperCase();
    totals.set(
      code,
      sumCents(totals.get(code) ?? sumCents(), row.amountDueCents),
    );
  }
  return [...totals.entries()].map(([currency, totalCents]) => ({
    currency,
    totalCents,
  }));
}
