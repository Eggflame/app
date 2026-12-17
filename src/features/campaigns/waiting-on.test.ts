import { describe, expect, it } from "vitest";
import type { CampaignStatus } from "@/features/campaigns/status";
import { asCents } from "@/lib/money";
import { deriveWaitingOn } from "./waiting-on";

const PAST = new Date("2026-09-01T00:00:00Z");
const FUTURE = new Date("2026-09-12T00:00:00Z");

describe("deriveWaitingOn", () => {
  it.each<CampaignStatus>(["draft", "cancelled"])(
    "is null when status is %s",
    (status) => {
      expect(
        deriveWaitingOn({
          status,
          archived: false,
          invoice: null,
          lineItems: [],
        }),
      ).toBeNull();
    },
  );

  it("waits on review when a deliverable is not approved", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "open",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "pending" },
          payout: null,
        },
        {
          amount: asCents(2000),
          deliverable: { status: "approved" },
          payout: null,
        },
      ],
    });
    expect(result).toEqual({ kind: "review", count: 1 });
  });

  it("waits on release when a payout is eligible", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: PAST,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(5000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: null,
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "pending",
          },
        },
      ],
    });
    expect(result).toEqual({ kind: "release", count: 1 });
  });

  it("asks to fix a missing invoice before pending approvals", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: null,
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "pending" },
          payout: null,
        },
      ],
    });
    expect(result).toEqual({ kind: "fix-invoice" });
  });

  it("asks to fix a draft invoice on an active campaign before pending approvals", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "draft",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "pending" },
          payout: null,
        },
      ],
    });
    expect(result).toEqual({ kind: "fix-invoice" });
  });

  it.each([
    ["missing", null],
    [
      "draft",
      {
        stripeInvoiceStatus: "draft",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
    ],
    [
      "void",
      {
        stripeInvoiceStatus: "void",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
    ],
    [
      "uncollectible",
      {
        stripeInvoiceStatus: "uncollectible",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
    ],
  ])(
    "is null for an archived campaign with a %s invoice",
    (_label, invoice) => {
      const result = deriveWaitingOn({
        status: "active",
        archived: true,
        invoice,
        lineItems: [
          {
            amount: asCents(1000),
            deliverable: { status: "pending" },
            payout: null,
          },
        ],
      });
      expect(result).toBeNull();
    },
  );

  it.each(["void", "uncollectible"])(
    "asks to fix a %s invoice before pending approvals",
    (stripeInvoiceStatus) => {
      const result = deriveWaitingOn({
        status: "active",
        archived: false,
        invoice: {
          stripeInvoiceStatus,
          fundsAvailableAt: null,
          amountRefunded: null,
          amountCredited: null,
        },
        lineItems: [
          {
            amount: asCents(1000),
            deliverable: { status: "pending" },
            payout: null,
          },
        ],
      });
      expect(result).toEqual({ kind: "fix-invoice" });
    },
  );

  it("waits on invoice when the invoice exists but isn't paid", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "open",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "approved" },
          payout: null,
        },
      ],
    });
    expect(result).toEqual({ kind: "invoice" });
  });

  it("waits on release even when the invoice's funds are not yet available", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: FUTURE,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(5000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: null,
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "pending",
          },
        },
      ],
    });
    expect(result).toEqual({ kind: "release", count: 1 });
  });

  it("is null when the only unreleased payout has no positive amount", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: PAST,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(0),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: null,
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "pending",
          },
        },
      ],
    });
    expect(result).toBeNull();
  });

  it.each([
    [2_000, null],
    [null, 2_000],
  ])(
    "does not wait on release when the invoice has %s refunded and %s credited",
    (amountRefunded, amountCredited) => {
      const result = deriveWaitingOn({
        status: "active",
        archived: false,
        invoice: {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: PAST,
          amountRefunded: asCents(amountRefunded),
          amountCredited: asCents(amountCredited),
        },
        lineItems: [
          {
            amount: asCents(5000),
            deliverable: { status: "approved" },
            payout: {
              stripeTransferId: null,
              stripeTransferAmount: null,
              transferAmountReversed: null,
              selfBillingStatus: "pending",
            },
          },
        ],
      });
      expect(result).toEqual({ kind: "blocked", count: 1 });
    },
  );

  it("is null once everything is settled", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: PAST,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: "tr_123",
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "issued",
          },
        },
      ],
    });
    expect(result).toBeNull();
  });

  it("asks to fix an uncollectible invoice on a completed campaign", () => {
    const result = deriveWaitingOn({
      status: "completed",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "uncollectible",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "approved" },
          payout: null,
        },
      ],
    });
    expect(result).toEqual({ kind: "fix-invoice" });
  });

  it("is null for an archived campaign with pending reviews", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: true,
      invoice: {
        stripeInvoiceStatus: "open",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(1000),
          deliverable: { status: "pending" },
          payout: null,
        },
      ],
    });
    expect(result).toBeNull();
  });

  it("asks to fix a failed self-billed invoice before a release", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: PAST,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(5000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: "tr_1",
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "failed",
          },
        },
        {
          amount: asCents(5000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: null,
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "pending",
          },
        },
      ],
    });
    expect(result).toEqual({ kind: "fix-self-billing" });
  });

  it("waiting-on does not ask to fix self-billing for a fully reversed payout", () => {
    const result = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: PAST,
        amountRefunded: null,
        amountCredited: null,
      },
      lineItems: [
        {
          amount: asCents(5000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: "tr_1",
            stripeTransferAmount: asCents(5000),
            transferAmountReversed: asCents(5000),
            selfBillingStatus: "failed",
          },
        },
      ],
    });
    expect(result).toBeNull();
  });
});
