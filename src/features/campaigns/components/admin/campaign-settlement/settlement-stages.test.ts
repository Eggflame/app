import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";
import { basePayout, makeSettlementRow } from "./fixtures";
import { deriveSettlementStages } from "./settlement-stages";

const params = (
  overrides: Partial<{
    active: boolean;
    releasing: boolean;
    amountFragment: string;
    invoiceHref: string | null;
  }> = {},
) => ({
  active: false,
  releasing: false,
  amountFragment: "$100.00",
  invoiceHref: null,
  ...overrides,
});

describe("deriveSettlementStages: approved", () => {
  it("is done with an 'Approved' fact once approved", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
    });
    expect(deriveSettlementStages(row, params()).approved).toEqual({
      state: "done",
      fact: "Approved",
    });
  });

  it("is current with a review prompt while pending on an active campaign", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "pending" },
    });
    expect(
      deriveSettlementStages(row, params({ active: true })).approved,
    ).toEqual({ state: "current", fact: "Waiting on your review" });
  });

  it("is pending with no fact while pending on an inactive campaign", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "pending" },
    });
    expect(
      deriveSettlementStages(row, params({ active: false })).approved,
    ).toEqual({ state: "pending", fact: null });
  });
});

describe("deriveSettlementStages: released", () => {
  it("is done with the credited amount and transfer link once released", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      payout: {
        ...basePayout,
        transferId: "tr_1",
        transferUrl: "https://dashboard.stripe.com/connect/transfers/tr_1",
        transferAmount: 9_800,
        transferCurrency: "eur",
      },
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "done",
      fact: "€98.00 credited",
      transferUrl: "https://dashboard.stripe.com/connect/transfers/tr_1",
    });
  });

  it("is loading while a release is in flight", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      invoicePaid: true,
      eligible: true,
    });
    expect(
      deriveSettlementStages(row, params({ releasing: true })).released,
    ).toEqual({ state: "loading", fact: "Transferring…" });
  });

  it("is pending, needing approval and invoice payment, before approval", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "pending" },
      invoicePaid: false,
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "pending",
      fact: "$100.00 · after approval and invoice payment",
    });
  });

  it("is pending, needing only approval, once the invoice is already paid", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "pending" },
      invoicePaid: true,
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "pending",
      fact: "$100.00 · after approval",
    });
  });

  it("is waiting on the brand invoice once approved but unpaid", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      invoicePaid: false,
    });
    expect(
      deriveSettlementStages(
        row,
        params({ invoiceHref: "/admin/invoices/inv_1" }),
      ).released,
    ).toEqual({
      state: "waiting",
      amountFragment: "$100.00",
      invoiceHref: "/admin/invoices/inv_1",
    });
  });

  it("is current and releasable once approved and invoice-paid", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      invoicePaid: true,
      eligible: true,
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "current",
      fact: "$100.00 · invoice paid",
      releasable: true,
      ineligibleReason: null,
    });
  });

  it("names the funds-available date while the payment has not landed", () => {
    const fundsAvailableAt = new Date("2999-01-01T00:00:00.000Z");
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      invoicePaid: true,
      eligible: false,
      fundsAvailableAt,
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "current",
      fact: `$100.00 · Funds available on ${formatDate(fundsAvailableAt)}`,
      releasable: false,
      ineligibleReason: `Funds available on ${formatDate(fundsAvailableAt)}`,
    });
  });

  it("is current but not releasable when the eligibility gate fails", () => {
    const row = makeSettlementRow({
      deliverable: { id: "del_1", status: "approved" },
      invoicePaid: true,
      eligible: false,
    });
    expect(deriveSettlementStages(row, params()).released).toEqual({
      state: "current",
      fact: "$100.00 · invoice paid",
      releasable: false,
      ineligibleReason: "Payout amount must be greater than 0",
    });
  });
});

describe("deriveSettlementStages: selfBilled", () => {
  it("is done with the invoice number once issued", () => {
    const row = makeSettlementRow({
      payout: {
        ...basePayout,
        selfBilling: "issued",
        selfBilledUrl: "https://dashboard.stripe.com/invoices/inv_1",
        selfBilledNumber: "INV-001",
      },
    });
    expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
      state: "done",
      invoiceUrl: "https://dashboard.stripe.com/invoices/inv_1",
      invoiceNumber: "INV-001",
    });
  });

  it("falls back to a null invoice number when issued without one", () => {
    const row = makeSettlementRow({
      payout: { ...basePayout, selfBilling: "issued" },
    });
    expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
      state: "done",
      invoiceUrl: null,
      invoiceNumber: null,
    });
  });

  it("is an error once issuance fails", () => {
    const row = makeSettlementRow({
      payout: { ...basePayout, selfBilling: "failed" },
    });
    expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
      state: "error",
      fact: "Issuance failed after the transfer",
    });
  });

  it("is pending before the payout releases", () => {
    const row = makeSettlementRow({
      payout: { ...basePayout, selfBilling: "pending" },
    });
    expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
      state: "pending",
      fact: "Issues automatically after release",
    });
  });
});
