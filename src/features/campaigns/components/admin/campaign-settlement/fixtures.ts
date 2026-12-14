import { parseMajor, sumCents, toCents } from "@/lib/money";
import type { InvoiceSummary, SettlementRow } from "./types";

export function makeInvoice(
  overrides: Partial<InvoiceSummary> = {},
): InvoiceSummary {
  return {
    id: "inv_1",
    stripeInvoiceStatus: "open",
    stripeInvoicePaidAt: null,
    stripeInvoiceDueDate: null,
    stripeInvoiceAmountDue: toCents(parseMajor("100")),
    stripeInvoiceTax: null,
    stripeDashboardUrl: "https://dashboard.stripe.com/invoices/inv_1",
    currency: "usd",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    fundsAvailableAt: null,
    amountRefunded: null,
    amountCredited: null,
    ...overrides,
  };
}

export const basePayout: NonNullable<SettlementRow["payout"]> = {
  id: "po_1",
  transferId: null,
  transferUrl: null,
  transferAmount: null,
  transferAmountReversed: null,
  transferCurrency: null,
  selfBilling: "pending",
  selfBilledUrl: null,
  selfBilledNumber: null,
};

export const failedPayout: NonNullable<SettlementRow["payout"]> = {
  ...basePayout,
  transferId: "tr_1",
  transferAmount: toCents(parseMajor("500")),
  transferAmountReversed: sumCents(),
  transferCurrency: "eur",
  selfBilling: "failed",
};

export const reversedFailedPayout: NonNullable<SettlementRow["payout"]> = {
  ...failedPayout,
  transferAmountReversed: toCents(parseMajor("500")),
};

export function makeSettlementRow(
  overrides: Partial<SettlementRow> = {},
): SettlementRow {
  return {
    lineItemId: "li_1",
    brief: "Post a reel",
    amountCents: toCents(parseMajor("100")),
    vatTreatment: "none",
    estimatedCents: null,
    creatorOrganizationId: "org_cr_1",
    creatorName: "Creator One",
    creatorCurrency: "usd",
    payoutMode: "manual",
    deliverable: { id: "del_1", status: "approved" },
    trackedLink: null,
    clicks: { tracked: false },
    payout: basePayout,
    releasableBeforePaid: false,
    eligible: false,
    invoicePaid: false,
    invoiceAdjusted: false,
    fundsAvailableAt: null,
    campaignCancelled: false,
    ...overrides,
  };
}
