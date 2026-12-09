import { describe, expect, it } from "vitest";
import type { EnrichedPayout } from "@/features/payouts/db";
import { formatCurrency } from "@/lib/format";
import { asCents } from "@/lib/money";
import { buildCampaignActivity, voidedInvoicesForActivity } from "./activity";
import { makeInvoice } from "./fixtures";

type ActivityInput = Parameters<typeof buildCampaignActivity>[0];
type ActivityCampaign = ActivityInput["campaign"];
type ActivityLineItem = ActivityCampaign["lineItems"][number];

const CREATED_AT = new Date("2026-01-01T10:00:00.000Z");
const ACTIVATED_AT = new Date("2026-01-02T10:00:00.000Z");
const INVOICE_AT = new Date("2026-01-03T10:00:00.000Z");
const PAID_AT = new Date("2026-01-04T10:00:00.000Z");
const APPROVED_AT = new Date("2026-01-05T10:00:00.000Z");
const TRANSFER_AT = new Date("2026-01-06T10:00:00.000Z");
const COMPLETED_AT = new Date("2026-01-07T10:00:00.000Z");
const UPDATED_AT = new Date("2026-01-08T10:00:00.000Z");

function makeCampaign(overrides: Partial<ActivityCampaign> = {}) {
  return {
    status: "active",
    currency: "EUR",
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    activatedAt: null,
    completedAt: null,
    cancelledAt: null,
    lineItems: [],
    ...overrides,
  } satisfies ActivityCampaign;
}

function makeLineItem(
  overrides: Partial<ActivityLineItem> = {},
): ActivityLineItem {
  return {
    amount: 10_000,
    deliverable: {
      status: "approved",
      updatedAt: UPDATED_AT,
      approvedAt: APPROVED_AT,
    },
    creator: { organization: { name: "Creator One" } },
    ...overrides,
  };
}

function makePayout(overrides: Partial<EnrichedPayout> = {}): EnrichedPayout {
  return {
    id: "po_1",
    stripeTransferId: "tr_1",
    selfBillingStatus: "pending",
    createdAt: CREATED_AT,
    campaign: { id: "cam_1", name: "Campaign One" },
    brand: { id: "br_1", name: "Brand One", slug: "brand-one" },
    creator: { id: "cr_1", name: "Creator One", slug: "creator-one" },
    lineItem: null,
    transfer: {
      id: "tr_1",
      amountReversed: null,
      amount: asCents(10_000),
      currency: "eur",
      created: TRANSFER_AT,
    },
    selfBilledInvoice: null,
    ...overrides,
  };
}

function build(overrides: Partial<ActivityInput> = {}) {
  return buildCampaignActivity({
    campaign: makeCampaign(),
    invoice: null,
    payouts: [],
    invoiceTotal: asCents(0),
    ...overrides,
  });
}

function ids(events: ReturnType<typeof buildCampaignActivity>) {
  return events.map((e) => e.id);
}

describe("buildCampaignActivity", () => {
  it("always emits the created event, even for an empty campaign", () => {
    expect(build()).toEqual([
      { id: "created", at: CREATED_AT, label: "Draft campaign created" },
    ]);
  });

  it("emits the activated event when activatedAt is set", () => {
    const events = build({
      campaign: makeCampaign({ activatedAt: ACTIVATED_AT }),
    });

    expect(events[1]).toEqual({
      id: "activated",
      at: ACTIVATED_AT,
      label: "Campaign activated · payouts seeded",
    });
  });

  it("emits invoice-created with the invoiceTotal, not the Stripe amount due", () => {
    const events = build({
      invoice: makeInvoice({
        currency: "EUR",
        createdAt: INVOICE_AT,
        stripeInvoiceAmountDue: asCents(99_999),
      }),
      invoiceTotal: asCents(12_345),
    });

    expect(events[1]).toEqual({
      id: "invoice-created",
      at: INVOICE_AT,
      label: `Invoice created · ${formatCurrency(asCents(12_345), "EUR")}`,
      action: {
        label: "Stripe invoice",
        href: "https://dashboard.stripe.com/invoices/inv_1",
      },
    });
    expect(events[1].label).not.toContain("999");
  });

  it("omits invoice-paid until stripeInvoicePaidAt is set", () => {
    expect(ids(build({ invoice: makeInvoice() }))).toEqual([
      "created",
      "invoice-created",
    ]);
  });

  it("emits invoice-paid once the brand has paid", () => {
    const events = build({
      invoice: makeInvoice({
        stripeInvoiceStatus: "paid",
        stripeInvoicePaidAt: PAID_AT,
      }),
    });

    expect(events[2]).toEqual({
      id: "invoice-paid",
      at: PAID_AT,
      label: "Invoice paid by brand",
      action: {
        label: "Stripe invoice",
        href: "https://dashboard.stripe.com/invoices/inv_1",
      },
    });
  });

  it("emits one approved event per approved deliverable, keyed by line item index", () => {
    const events = build({
      campaign: makeCampaign({
        lineItems: [
          makeLineItem({
            deliverable: {
              status: "pending",
              updatedAt: UPDATED_AT,
              approvedAt: null,
            },
          }),
          makeLineItem({
            creator: { organization: { name: "Creator Two" } },
          }),
        ],
      }),
    });

    expect(events.slice(1)).toEqual([
      {
        id: "approved-1",
        at: APPROVED_AT,
        label: "Approved Creator Two's deliverable",
      },
    ]);
  });

  it("falls back to updatedAt when a legacy row has no approvedAt", () => {
    const events = build({
      campaign: makeCampaign({
        lineItems: [
          makeLineItem({
            deliverable: {
              status: "approved",
              updatedAt: UPDATED_AT,
              approvedAt: null,
            },
          }),
        ],
      }),
    });

    expect(events[1]).toMatchObject({ id: "approved-0", at: UPDATED_AT });
  });

  it("skips line items with no deliverable and pending deliverables", () => {
    const events = build({
      campaign: makeCampaign({
        lineItems: [
          makeLineItem({ deliverable: null }),
          makeLineItem({
            deliverable: {
              status: "pending",
              updatedAt: UPDATED_AT,
              approvedAt: null,
            },
          }),
        ],
      }),
    });

    expect(ids(events)).toEqual(["created"]);
  });

  it("emits a released event per payout with a transfer", () => {
    const events = build({ payouts: [makePayout()] });

    expect(events[1]).toEqual({
      id: "released-po_1",
      at: TRANSFER_AT,
      label: `Released ${formatCurrency(asCents(10_000), "eur")} to Creator One`,
    });
  });

  it("skips payouts without a transfer entirely", () => {
    const events = build({
      payouts: [
        makePayout({
          stripeTransferId: null,
          transfer: null,
          selfBillingStatus: "failed",
        }),
      ],
    });

    expect(ids(events)).toEqual(["created"]);
  });

  it("emits a self-billed event with the invoice number and hosted url", () => {
    const events = build({
      payouts: [
        makePayout({
          selfBillingStatus: "issued",
          selfBilledInvoice: {
            number: "SB-001",
            hostedUrl: "https://invoice.stripe.com/sb-001",
          },
        }),
      ],
    });

    expect(events[2]).toEqual({
      id: "self-billed-po_1",
      at: TRANSFER_AT,
      label: "Self-billed invoice SB-001 issued for Creator One",
      action: {
        label: "View invoice",
        href: "https://invoice.stripe.com/sb-001",
      },
    });
  });

  it("drops the number and the action when the self-billed invoice has neither", () => {
    const events = build({
      payouts: [
        makePayout({
          selfBillingStatus: "issued",
          selfBilledInvoice: { number: null, hostedUrl: null },
        }),
      ],
    });

    expect(events[2]).toEqual({
      id: "self-billed-po_1",
      at: TRANSFER_AT,
      label: "Self-billed invoice issued for Creator One",
      action: undefined,
    });
  });

  it("omits the self-billed event when issued but no invoice record is attached", () => {
    const events = build({
      payouts: [
        makePayout({ selfBillingStatus: "issued", selfBilledInvoice: null }),
      ],
    });

    expect(ids(events)).toEqual(["created", "released-po_1"]);
  });

  it("emits a self-billed-failed event for failed self-billing", () => {
    const events = build({
      payouts: [makePayout({ selfBillingStatus: "failed" })],
    });

    expect(events[2]).toEqual({
      id: "self-billed-failed-po_1",
      at: TRANSFER_AT,
      label: "Self-billed invoice for Creator One failed",
    });
  });

  it("stamps the self-billed event with the transfer time, not a distinct issuance time", () => {
    const events = build({
      payouts: [
        makePayout({
          selfBillingStatus: "issued",
          selfBilledInvoice: { number: "SB-001", hostedUrl: null },
        }),
      ],
    });

    expect(events[1].at).toBe(events[2].at);
  });

  it("emits completed when completedAt is set", () => {
    const events = build({
      campaign: makeCampaign({ completedAt: COMPLETED_AT }),
    });

    expect(events[1]).toEqual({
      id: "completed",
      at: COMPLETED_AT,
      label: "Campaign completed · invoice paid, deliverables approved",
    });
  });

  it("emits cancelled at cancelledAt, not at a later updatedAt", () => {
    const cancelledAt = new Date("2026-01-06T12:00:00.000Z");
    const events = build({
      campaign: makeCampaign({ status: "cancelled", cancelledAt }),
    });

    expect(events[1]).toEqual({
      id: "cancelled",
      at: cancelledAt,
      label: "Campaign cancelled",
    });
  });

  it("falls back to updatedAt for a campaign cancelled before cancelledAt existed", () => {
    const events = build({
      campaign: makeCampaign({ status: "cancelled" }),
    });

    expect(events[1]).toEqual({
      id: "cancelled",
      at: UPDATED_AT,
      label: "Campaign cancelled",
    });
  });

  it("can emit both completed and cancelled for a cancelled campaign that had completedAt", () => {
    const events = build({
      campaign: makeCampaign({
        status: "cancelled",
        completedAt: COMPLETED_AT,
      }),
    });

    expect(ids(events)).toEqual(["created", "completed", "cancelled"]);
  });

  it("emits the full feed in insertion order for a fully settled campaign", () => {
    const events = build({
      campaign: makeCampaign({
        status: "completed",
        activatedAt: ACTIVATED_AT,
        completedAt: COMPLETED_AT,
        lineItems: [makeLineItem()],
      }),
      invoice: makeInvoice({
        stripeInvoiceStatus: "paid",
        stripeInvoicePaidAt: PAID_AT,
      }),
      payouts: [
        makePayout({
          selfBillingStatus: "issued",
          selfBilledInvoice: { number: "SB-001", hostedUrl: null },
        }),
      ],
      invoiceTotal: asCents(10_000),
    });

    expect(ids(events)).toEqual([
      "created",
      "activated",
      "invoice-created",
      "invoice-paid",
      "approved-0",
      "released-po_1",
      "self-billed-po_1",
      "completed",
    ]);
  });

  it("emits a voided event per void invoice, stamped with the Stripe void time", () => {
    const voidedAt = new Date("2026-01-09T10:00:00.000Z");
    const events = build({
      voidedInvoices: [
        {
          id: "inv_1",
          stripeInvoiceNumber: "FAKE-0001",
          stripeInvoiceVoidedAt: voidedAt,
          updatedAt: UPDATED_AT,
        },
      ],
    });

    expect(events[1]).toEqual({
      id: "invoice-voided-inv_1",
      at: voidedAt,
      label: "Invoice FAKE-0001 voided",
    });
  });

  it("falls back to updatedAt and drops the number when Stripe never sent one", () => {
    const events = build({
      voidedInvoices: [
        {
          id: "inv_1",
          stripeInvoiceNumber: null,
          stripeInvoiceVoidedAt: null,
          updatedAt: UPDATED_AT,
        },
      ],
    });

    expect(events[1]).toEqual({
      id: "invoice-voided-inv_1",
      at: UPDATED_AT,
      label: "Invoice voided",
    });
  });

  it("does not sort by timestamp - events come out in insertion order", () => {
    const events = build({
      campaign: makeCampaign({
        status: "cancelled",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        activatedAt: new Date("2026-01-15T00:00:00.000Z"),
      }),
    });

    expect(ids(events)).toEqual(["created", "activated", "cancelled"]);
    expect(events.map((e) => e.at.getTime())).toEqual([
      new Date("2026-02-01T00:00:00.000Z").getTime(),
      new Date("2026-01-15T00:00:00.000Z").getTime(),
      new Date("2026-01-01T00:00:00.000Z").getTime(),
    ]);
  });
});

describe("voidedInvoicesForActivity", () => {
  const invoice = (id: string, stripeInvoiceStatus: string) => ({
    id,
    stripeInvoiceStatus,
    stripeInvoiceNumber: null,
    stripeInvoiceVoidedAt: null,
    updatedAt: UPDATED_AT,
  });

  it.each([
    {
      rule: "keeps the current invoice once a cancel voided it",
      history: [invoice("inv_current", "void")],
      expected: ["inv_current"],
    },
    {
      rule: "keeps a voided invoice that a new invoice replaced",
      history: [invoice("inv_current", "open"), invoice("inv_old", "void")],
      expected: ["inv_old"],
    },
    {
      rule: "keeps both when the replacement was voided too, each once",
      history: [invoice("inv_current", "void"), invoice("inv_old", "void")],
      expected: ["inv_current", "inv_old"],
    },
  ])("$rule", ({ history, expected }) => {
    expect(voidedInvoicesForActivity(history).map((i) => i.id)).toEqual(
      expected,
    );
  });
});
