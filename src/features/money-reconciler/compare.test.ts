import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { compareCampaign } from "./compare";
import type {
  ReconcileCampaign,
  StripeInvoiceState,
  StripeState,
  StripeTransferState,
} from "./types";

const invoice = (
  overrides: Partial<ReconcileCampaign["invoices"][number]> = {},
): ReconcileCampaign["invoices"][number] => ({
  stripeInvoiceId: "in_1",
  stripeInvoiceStatus: "paid",
  stripeInvoiceAmountDue: 1000,
  stripeInvoiceAmountPaid: 1000,
  stripeInvoiceCurrency: "eur",
  amountRefunded: null,
  amountCredited: null,
  ...overrides,
});

const payout = (
  overrides: Partial<ReconcileCampaign["payouts"][number]> = {},
): ReconcileCampaign["payouts"][number] => ({
  id: "po_1",
  stripeTransferId: "tr_1",
  stripeTransferAmount: 500,
  stripeTransferCurrency: "eur",
  transferAmountReversed: null,
  lineItem: { creator: { stripeAccountId: "acct_1" } },
  selfBilledInvoice: { stripeInvoiceId: "in_sb", stripeAccountId: "acct_1" },
  ...overrides,
});

const campaign = (
  overrides: Partial<ReconcileCampaign> = {},
): ReconcileCampaign => ({
  id: "c1",
  createdAt: new Date("2026-01-01"),
  invoices: [invoice()],
  payouts: [payout()],
  ...overrides,
});

const remoteInvoice = (
  overrides: Partial<StripeInvoiceState> = {},
): StripeInvoiceState => ({
  id: "in_1",
  status: "paid",
  amountDue: asCents(1000),
  amountPaid: asCents(1000),
  currency: "eur",
  charges: [],
  creditNotes: [],
  ...overrides,
});

const remoteTransfer = (
  overrides: Partial<StripeTransferState> = {},
): StripeTransferState => ({
  id: "tr_1",
  amount: asCents(500),
  currency: "eur",
  destination: "acct_1",
  amountReversed: asCents(0),
  reversalIds: [],
  payoutId: "po_1",
  campaignId: "c1",
  ...overrides,
});

const state = (overrides: Partial<StripeState> = {}): StripeState => ({
  invoices: { in_1: remoteInvoice() },
  transfers: [remoteTransfer()],
  selfBilledInvoices: [
    { id: "in_sb", accountId: "acct_1", payoutId: "po_1", status: "paid" },
  ],
  missingSelfBilledIds: [],
  ...overrides,
});

const kinds = (mismatches: { kind: string }[]) =>
  mismatches.map((mismatch) => mismatch.kind);

describe("compareCampaign", () => {
  it("reports nothing when both sides agree", () => {
    expect(compareCampaign(campaign(), state())).toEqual([]);
  });

  it("reports a stale draft finalized in Stripe", () => {
    const result = compareCampaign(
      campaign({ invoices: [invoice({ stripeInvoiceStatus: "draft" })] }),
      state({ invoices: { in_1: remoteInvoice({ status: "open" }) } }),
    );
    expect(result).toContainEqual({
      campaignId: "c1",
      kind: "invoice_status",
      entityId: "in_1",
      db: "draft",
      stripe: "open",
    });
  });

  it("reports an invoice missing in Stripe", () => {
    const result = compareCampaign(
      campaign(),
      state({ invoices: { in_1: null } }),
    );
    expect(kinds(result)).toEqual(["invoice_status"]);
  });

  it("reports an amount that drifted", () => {
    const result = compareCampaign(
      campaign(),
      state({
        invoices: {
          in_1: remoteInvoice({
            amountDue: asCents(1210),
            amountPaid: asCents(1210),
          }),
        },
      }),
    );
    expect(kinds(result)).toEqual(["invoice_amount"]);
  });

  it("ignores amounts the database never stored", () => {
    const result = compareCampaign(
      campaign({
        invoices: [
          invoice({
            stripeInvoiceAmountDue: null,
            stripeInvoiceAmountPaid: null,
          }),
        ],
      }),
      state(),
    );
    expect(result).toEqual([]);
  });

  it("reports a refund and a credit note the database has not recorded", () => {
    const result = compareCampaign(
      campaign(),
      state({
        invoices: {
          in_1: remoteInvoice({
            charges: [
              {
                id: "ch_1",
                amount: asCents(1000),
                amountRefunded: asCents(300),
              },
            ],
            creditNotes: [{ id: "cn_1", total: asCents(200) }],
          }),
        },
      }),
    );
    expect(result).toEqual([
      {
        campaignId: "c1",
        kind: "refund_unrecorded",
        entityId: "in_1",
        db: { amountRefunded: 0 },
        stripe: { amountRefunded: 300 },
      },
      {
        campaignId: "c1",
        kind: "credit_note_unrecorded",
        entityId: "in_1",
        db: { amountCredited: 0 },
        stripe: { amountCredited: 200, creditNoteIds: ["cn_1"] },
      },
    ]);
  });

  it("reports no refund or credit mismatch when the stored amounts equal Stripe", () => {
    const result = compareCampaign(
      campaign({
        invoices: [invoice({ amountRefunded: 300, amountCredited: 200 })],
      }),
      state({
        invoices: {
          in_1: remoteInvoice({
            charges: [
              {
                id: "ch_1",
                amount: asCents(1000),
                amountRefunded: asCents(300),
              },
            ],
            creditNotes: [{ id: "cn_1", total: asCents(200) }],
          }),
        },
      }),
    );
    expect(result).toEqual([]);
  });

  it("reports a refund when the stored amount is stale", () => {
    const result = compareCampaign(
      campaign({ invoices: [invoice({ amountRefunded: 100 })] }),
      state({
        invoices: {
          in_1: remoteInvoice({
            charges: [
              {
                id: "ch_1",
                amount: asCents(1000),
                amountRefunded: asCents(300),
              },
            ],
          }),
        },
      }),
    );
    expect(kinds(result)).toEqual(["refund_unrecorded"]);
  });

  it("reports a transfer in Stripe the database does not know", () => {
    const result = compareCampaign(
      campaign({ payouts: [payout({ stripeTransferId: null })] }),
      state(),
    );
    expect(result).toContainEqual(
      expect.objectContaining({
        kind: "transfer_missing_in_db",
        entityId: "tr_1",
      }),
    );
  });

  it("does not report another campaign's transfer", () => {
    const result = compareCampaign(
      campaign(),
      state({
        transfers: [
          remoteTransfer(),
          remoteTransfer({ id: "tr_x", payoutId: "po_x", campaignId: "c2" }),
        ],
      }),
    );
    expect(result).toEqual([]);
  });

  it("reports a recorded transfer Stripe cannot find", () => {
    const result = compareCampaign(campaign(), state({ transfers: [] }));
    expect(result).toContainEqual(
      expect.objectContaining({
        kind: "transfer_missing_in_stripe",
        entityId: "tr_1",
        stripe: null,
      }),
    );
  });

  it("reports a transfer amount that differs", () => {
    const result = compareCampaign(
      campaign(),
      state({ transfers: [remoteTransfer({ amount: asCents(450) })] }),
    );
    expect(kinds(result)).toEqual(["transfer_amount"]);
  });

  it("reports a reversal the database has not recorded", () => {
    const result = compareCampaign(
      campaign(),
      state({
        transfers: [
          remoteTransfer({
            amountReversed: asCents(500),
            reversalIds: ["trr_1"],
          }),
        ],
      }),
    );
    expect(result).toContainEqual(
      expect.objectContaining({
        kind: "transfer_reversed",
        entityId: "tr_1",
        db: { payoutId: "po_1", amountReversed: 0 },
        stripe: { amountReversed: 500, reversalIds: ["trr_1"] },
      }),
    );
  });

  it("reports no reversal mismatch when the stored amount equals Stripe", () => {
    const result = compareCampaign(
      campaign({ payouts: [payout({ transferAmountReversed: 500 })] }),
      state({
        transfers: [
          remoteTransfer({
            amountReversed: asCents(500),
            reversalIds: ["trr_1"],
          }),
        ],
      }),
    );
    expect(result).toEqual([]);
  });

  it("reports a released payout without any self-billed invoice", () => {
    const result = compareCampaign(
      campaign({ payouts: [payout({ selfBilledInvoice: null })] }),
      state({ selfBilledInvoices: [] }),
    );
    expect(result).toEqual([
      {
        campaignId: "c1",
        kind: "self_billed_missing",
        entityId: "po_1",
        db: null,
        stripe: null,
      },
    ]);
  });

  it("reports a self-billed invoice that exists only in Stripe", () => {
    const result = compareCampaign(
      campaign({ payouts: [payout({ selfBilledInvoice: null })] }),
      state(),
    );
    expect(result).toContainEqual(
      expect.objectContaining({
        kind: "self_billed_missing",
        db: null,
        stripe: { invoiceId: "in_sb" },
      }),
    );
  });

  it("reports a recorded self-billed invoice missing in Stripe", () => {
    const result = compareCampaign(
      campaign(),
      state({ selfBilledInvoices: [], missingSelfBilledIds: ["in_sb"] }),
    );
    expect(result).toContainEqual(
      expect.objectContaining({
        kind: "self_billed_missing",
        db: { invoiceId: "in_sb" },
        stripe: null,
      }),
    );
  });

  it("skips payouts that have no transfer yet", () => {
    const result = compareCampaign(
      campaign({
        payouts: [payout({ stripeTransferId: null, selfBilledInvoice: null })],
      }),
      state({ transfers: [], selfBilledInvoices: [] }),
    );
    expect(result).toEqual([]);
  });
});
