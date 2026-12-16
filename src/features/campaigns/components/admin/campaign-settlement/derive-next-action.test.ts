import { describe, expect, it } from "vitest";
import { asCents, type Cents } from "@/lib/money";
import { deriveNextAction } from "./derive-next-action";
import {
  basePayout,
  failedPayout,
  makeInvoice,
  makeSettlementRow,
  reversedFailedPayout,
} from "./fixtures";

const makeRow = makeSettlementRow;

describe("deriveNextAction", () => {
  it("returns cancelled for a cancelled campaign regardless of invoice state", () => {
    expect(
      deriveNextAction({
        campaignStatus: "cancelled",
        locked: false,
        invoice: null,
        rows: [],
      }),
    ).toEqual({ kind: "cancelled" });
  });

  it("returns activate-draft, disabled with a zero total", () => {
    expect(
      deriveNextAction({
        campaignStatus: "draft",
        locked: false,
        invoice: null,
        rows: [],
        invoiceTotal: asCents(0),
      }),
    ).toEqual({ kind: "activate-draft", disabled: true });
  });

  it("returns activate-draft, enabled once there are line items", () => {
    expect(
      deriveNextAction({
        campaignStatus: "draft",
        locked: false,
        invoice: null,
        rows: [makeRow()],
        invoiceTotal: makeRow().amountCents,
      }),
    ).toEqual({ kind: "activate-draft", disabled: false });
  });

  it("returns activate-draft, enabled for a fee-only draft with no line items", () => {
    expect(
      deriveNextAction({
        campaignStatus: "draft",
        locked: false,
        invoice: null,
        rows: [],
        invoiceTotal: asCents(5_000),
      }),
    ).toEqual({ kind: "activate-draft", disabled: false });
  });

  it("returns invoice-missing when active with no invoice", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: null,
        rows: [],
      }),
    ).toEqual({ kind: "invoice-missing" });
  });

  it("returns invoice-draft when active with a draft invoice, even with pending deliverables", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
        rows: [makeRow({ deliverable: { id: "del_1", status: "pending" } })],
      }),
    ).toEqual({ kind: "invoice-draft" });
  });

  it("returns archived-invoice when locked with no invoice", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: true,
        invoice: null,
        rows: [makeRow({ deliverable: { id: "del_1", status: "pending" } })],
      }),
    ).toEqual({ kind: "archived-invoice" });
  });

  it("returns archived-invoice when locked with a draft invoice", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: true,
        invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
        rows: [makeRow({ deliverable: { id: "del_1", status: "pending" } })],
      }),
    ).toEqual({ kind: "archived-invoice" });
  });

  it("returns invoice-unresolvable when void, even with a failed self-billed row", () => {
    const rows = [makeRow({ payout: failedPayout })];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
        rows,
      }),
    ).toEqual({ kind: "invoice-unresolvable", replaceable: true });
  });

  describe("replacement invoice", () => {
    const released = [
      makeRow({ payout: { ...basePayout, transferId: "tr_1" } }),
    ];

    it.each(["void", "uncollectible"])(
      "is offered when the %s invoice follows a released payout",
      (stripeInvoiceStatus) => {
        expect(
          deriveNextAction({
            campaignStatus: "active",
            locked: false,
            invoice: makeInvoice({ stripeInvoiceStatus }),
            rows: released,
          }),
        ).toEqual({ kind: "invoice-unresolvable", replaceable: true });
      },
    );

    it("is not offered when the only released payout was fully reversed", () => {
      expect(
        deriveNextAction({
          campaignStatus: "active",
          locked: false,
          invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
          rows: [
            makeRow({
              payout: {
                ...basePayout,
                transferId: "tr_1",
                transferAmount: asCents(5000),
                transferAmountReversed: asCents(5000),
              },
            }),
          ],
        }),
      ).toEqual({ kind: "invoice-unresolvable", replaceable: false });
    });

    it("is not offered on an archived campaign", () => {
      expect(
        deriveNextAction({
          campaignStatus: "active",
          locked: true,
          invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
          rows: released,
        }),
      ).toEqual({ kind: "invoice-unresolvable", replaceable: false });
    });

    it("is not offered without a released payout", () => {
      expect(
        deriveNextAction({
          campaignStatus: "active",
          locked: false,
          invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
          rows: [makeRow({ payout: { ...basePayout, transferId: null } })],
        }),
      ).toEqual({ kind: "invoice-unresolvable", replaceable: false });
    });
  });

  it("prioritizes a failed self-billed invoice over releasing eligible payouts", () => {
    const rows = [
      makeRow({
        creatorName: "Creator Two",
        payout: { ...failedPayout, id: "po_2" },
      }),
      makeRow({
        lineItemId: "li_2",
        creatorName: "Creator Three",
        eligible: true,
        amountCents: asCents(5_000),
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({
      kind: "self-billed-failed",
      payoutId: "po_2",
      creatorName: "Creator Two",
    });
  });

  it("the next action is not 'self-billed-failed' when the failed payout's transfer is fully reversed", () => {
    const rows = [
      makeRow({ payout: reversedFailedPayout }),
      makeRow({
        lineItemId: "li_2",
        creatorName: "Creator Two",
        payout: { ...basePayout, id: "po_2" },
        eligible: true,
        amountCents: asCents(5_000),
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toMatchObject({ kind: "release-payouts", payoutIds: ["po_2"] });
  });

  it("prioritizes approving pending deliverables over releasing eligible payouts", () => {
    const rows = [
      makeRow({ eligible: true, amountCents: asCents(5_000) }),
      makeRow({
        lineItemId: "li_2",
        creatorName: "Creator Two",
        deliverable: { id: "del_2", status: "pending" },
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({
      kind: "approve-deliverables",
      deliverableIds: ["del_2"],
      awaitingPayment: false,
      autoRelease: false,
    });
  });

  it("prioritizes approving pending deliverables over a failed self-billed invoice", () => {
    const rows = [
      makeRow({
        creatorName: "Creator Two",
        payout: { ...failedPayout, id: "po_2" },
      }),
      makeRow({
        lineItemId: "li_2",
        creatorName: "Creator Three",
        deliverable: { id: "del_2", status: "pending" },
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows,
      }),
    ).toEqual({
      kind: "approve-deliverables",
      deliverableIds: ["del_2"],
      awaitingPayment: true,
      autoRelease: false,
    });
  });

  it("falls back to self-billed-failed on a non-active campaign, even with unapproved deliverables", () => {
    const rows = [
      makeRow({
        creatorName: "Creator Two",
        payout: { ...failedPayout, id: "po_2" },
        deliverable: { id: "del_1", status: "pending" },
      }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "completed",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({
      kind: "self-billed-failed",
      payoutId: "po_2",
      creatorName: "Creator Two",
    });
  });

  it("returns approve-deliverables when nothing is eligible yet", () => {
    const rows = [makeRow({ deliverable: { id: "del_1", status: "pending" } })];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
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

  it("offers no approval on an archived campaign that is still active", () => {
    const rows = [
      makeRow({ deliverable: { id: "del_1", status: "pending" } }),
      makeRow({ deliverable: { id: "del_2", status: "pending" } }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: true,
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows,
      }),
    ).toEqual({ kind: "archived", pendingCount: 2 });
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
        locked: false,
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
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows: [makeRow({ deliverable: { id: "del_1", status: "approved" } })],
      }),
    ).toEqual({ kind: "waiting-on-payment" });
  });

  it("returns release-payouts even while the invoice's funds are still clearing", () => {
    const fundsAvailableAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const rows = [
      makeRow({ invoicePaid: true, fundsAvailableAt, eligible: true }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid", fundsAvailableAt }),
        rows,
      }),
    ).toEqual({
      kind: "release-payouts",
      payoutIds: [rows[0].payout?.id],
      creatorNames: [rows[0].creatorName],
      sumCents: rows[0].amountCents,
    });
  });

  it("offers no release on an archived campaign that is still active", () => {
    const rows = [
      makeRow({ invoicePaid: true, eligible: true }),
      makeRow({ invoicePaid: true, eligible: true }),
    ];
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: true,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows,
      }),
    ).toEqual({ kind: "archived-release", payoutCount: 2 });
  });

  it("skips release-payouts once every payout has transferred", () => {
    const fundsAvailableAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
        invoice: makeInvoice({ stripeInvoiceStatus: "paid", fundsAvailableAt }),
        rows: [
          makeRow({
            invoicePaid: true,
            fundsAvailableAt,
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

  it("returns settled once paid, approved, and released with no pending self-billed invoices", () => {
    expect(
      deriveNextAction({
        campaignStatus: "active",
        locked: false,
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
        locked: false,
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

describe("deriveNextAction on an adjusted invoice", () => {
  const blockedFor = (amounts: {
    amountRefunded?: Cents;
    amountCredited?: Cents;
  }) =>
    deriveNextAction({
      campaignStatus: "active",
      locked: false,
      invoice: makeInvoice({ stripeInvoiceStatus: "paid", ...amounts }),
      rows: [makeRow({ invoicePaid: true, invoiceAdjusted: true })],
    });
  const blocked = {
    kind: "payouts-blocked",
    payouts: [{ payoutId: basePayout.id, creatorName: "Creator One" }],
  };

  it("a paid invoice with a credit note and an approved, unreleased payout is payouts-blocked, not settled", () => {
    expect(blockedFor({ amountCredited: asCents(1_000) })).toEqual(blocked);
  });

  it("a paid invoice with a refund and an approved, unreleased payout is payouts-blocked, not settled", () => {
    expect(blockedFor({ amountRefunded: asCents(1_000) })).toEqual(blocked);
  });
});
