import { describe, expect, it } from "vitest";
import { deriveNextAction } from "./derive-next-action";
import type { InvoiceSummary, SettlementRow } from "./types";

function makeInvoice(overrides: Partial<NonNullable<InvoiceSummary>> = {}) {
  return {
    id: "inv_1",
    stripeInvoiceStatus: "open",
    stripeInvoicePaidAt: null,
    stripeInvoiceDueDate: null,
    stripeInvoiceAmountDue: 10_000,
    stripeDashboardUrl: "https://dashboard.stripe.com/invoices/inv_1",
    currency: "usd",
    createdAt: new Date(),
    ...overrides,
  };
}

const basePayout: NonNullable<SettlementRow["payout"]> = {
  id: "po_1",
  transferId: null,
  transferUrl: null,
  transferAmount: null,
  transferCurrency: null,
  selfBilling: "pending",
  selfBilledUrl: null,
  selfBilledNumber: null,
};

function makeRow(overrides: Partial<SettlementRow> = {}): SettlementRow {
  return {
    lineItemId: "li_1",
    brief: "Post a reel",
    amountCents: 10_000,
    estimatedCents: null,
    creatorOrganizationId: "org_cr_1",
    creatorName: "Creator One",
    creatorCurrency: "usd",
    payoutMode: "manual",
    deliverable: { id: "del_1", status: "approved" },
    payout: basePayout,
    eligible: false,
    invoicePaid: false,
    ...overrides,
  };
}

describe("deriveNextAction", () => {
  it("returns cancelled for a cancelled campaign regardless of invoice state", () => {
    expect(
      deriveNextAction({
        campaignStatus: "cancelled",
        invoice: null,
        rows: [],
      }),
    ).toEqual({ kind: "cancelled" });
  });

  it("returns activate-draft, disabled without line items", () => {
    expect(
      deriveNextAction({ campaignStatus: "draft", invoice: null, rows: [] }),
    ).toEqual({ kind: "activate-draft", disabled: true });
  });

  it("returns activate-draft, enabled once there are line items", () => {
    expect(
      deriveNextAction({
        campaignStatus: "draft",
        invoice: null,
        rows: [makeRow()],
      }),
    ).toEqual({ kind: "activate-draft", disabled: false });
  });

  it("returns invoice-missing when active with no invoice", () => {
    expect(
      deriveNextAction({ campaignStatus: "active", invoice: null, rows: [] }),
    ).toEqual({ kind: "invoice-missing" });
  });

  it("returns invoice-unresolvable when void, even with a failed self-billed row", () => {
    const rows = [
      makeRow({ payout: { ...basePayout, selfBilling: "failed" } }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
        rows,
      }),
    ).toEqual({ kind: "invoice-unresolvable" });
  });

  it("prioritizes a failed self-billed invoice over finalizing the brand invoice", () => {
    const rows = [
      makeRow({
        creatorName: "Creator Two",
        payout: { ...basePayout, id: "po_2", selfBilling: "failed" },
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
        rows,
      }),
    ).toEqual({
      kind: "self-billed-failed",
      payoutId: "po_2",
      creatorName: "Creator Two",
    });
  });

  it("returns finalize-invoice for a draft invoice with no failures", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
        rows: [],
      }),
    ).toEqual({ kind: "finalize-invoice", invoiceId: "inv_1" });
  });

  it("prioritizes releasing eligible payouts over approving pending deliverables", () => {
    const rows = [
      makeRow({ eligible: true, amountCents: 5_000 }),
      makeRow({
        lineItemId: "li_2",
        creatorName: "Creator Two",
        deliverable: { id: "del_2", status: "pending" },
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({
      kind: "release-payouts",
      payoutIds: ["po_1"],
      creatorNames: ["Creator One"],
      sumCents: 5_000,
    });
  });

  it("returns approve-deliverables when nothing is eligible yet", () => {
    const rows = [makeRow({ deliverable: { id: "del_1", status: "pending" } })];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows,
      }),
    ).toEqual({
      kind: "approve-deliverables",
      deliverableIds: ["del_1"],
      awaitingPayment: true,
      autoRelease: false,
    });
  });

  it("flags autoRelease when a pending creator is on auto-payout and the invoice is paid", () => {
    const rows = [
      makeRow({
        deliverable: { id: "del_1", status: "pending" },
        payoutMode: "auto",
        invoicePaid: true,
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({
      kind: "approve-deliverables",
      deliverableIds: ["del_1"],
      awaitingPayment: false,
      autoRelease: true,
    });
  });

  it("returns waiting-on-payment once everything is approved but the invoice is unpaid", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows: [makeRow({ deliverable: { id: "del_1", status: "approved" } })],
      }),
    ).toEqual({ kind: "waiting-on-payment" });
  });

  it("returns settled once paid, approved, and released with no pending self-billed invoices", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows: [
          makeRow({
            payout: {
              ...basePayout,
              transferId: "tr_1",
              selfBilling: "issued",
            },
          }),
        ],
      }),
    ).toEqual({ kind: "settled", pendingSelfBilled: 0 });
  });

  it("counts pending self-billed invoices once settled", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows: [
          makeRow({
            payout: { ...basePayout, transferId: "tr_1" },
          }),
        ],
      }),
    ).toEqual({ kind: "settled", pendingSelfBilled: 1 });
  });
});
