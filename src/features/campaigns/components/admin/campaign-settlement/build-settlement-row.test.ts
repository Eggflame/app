import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSettlementRow } from "./build-settlement-row";

afterEach(() => {
  vi.unstubAllEnvs();
});

const baseInput = {
  lineItemId: "li_1",
  brief: "Post a reel",
  amountCents: 10_000,
  vatTreatment: "none",
  campaignCurrency: "usd",
  creatorOrganizationId: "org_cr_1",
  creatorName: "Creator One",
  creatorCurrency: "usd",
  fxRate: null,
  payoutMode: "manual",
  deliverable: null,
  trackedLink: null,
  payout: null,
  invoiceStatus: null,
  invoiceFundsAvailableAt: null,
  invoiceAmountRefunded: null,
  invoiceAmountCredited: null,
  campaignCancelled: false,
} as const;

describe("buildSettlementRow", () => {
  it("builds a draft-branch row with no deliverable or payout yet", () => {
    const row = buildSettlementRow(baseInput);

    expect(row).toEqual({
      lineItemId: "li_1",
      brief: "Post a reel",
      createdAt: undefined,
      amountCents: 10_000,
      vatTreatment: "none",
      estimatedCents: null,
      creatorOrganizationId: "org_cr_1",
      creatorName: "Creator One",
      creatorCurrency: "usd",
      payoutMode: "manual",
      deliverable: null,
      trackedLink: null,
      clicks: { tracked: false },
      payout: null,
      eligible: false,
      releasableBeforePaid: false,
      invoicePaid: false,
      fundsAvailableAt: null,
      campaignCancelled: false,
    });
  });

  describe("releasableBeforePaid", () => {
    const approvedOnOpenInvoice = {
      ...baseInput,
      campaignCurrency: "eur",
      deliverable: { id: "del_1", status: "approved" as const },
      payout: {
        id: "po_1",
        stripeTransferId: null,
        transferAmount: null,
        transferAmountReversed: null,
        transferCurrency: null,
        selfBilling: "pending" as const,
        selfBilledUrl: null,
        selfBilledNumber: null,
      },
      invoiceStatus: "open",
    };

    it("is offered on an open invoice with an approved deliverable, and the row is not selectable for bulk release", () => {
      const row = buildSettlementRow(approvedOnOpenInvoice);

      expect(row.releasableBeforePaid).toBe(true);
      expect(row.eligible).toBe(false);
    });

    it.each([
      ["a paid invoice", { invoiceStatus: "paid" }],
      ["a draft invoice", { invoiceStatus: "draft" }],
      [
        "a pending deliverable",
        {
          deliverable: { id: "del_1", status: "pending" as const },
        },
      ],
      ["a cancelled campaign", { campaignCancelled: true }],
      ["a currency Stripe does not hold", { campaignCurrency: "gbp" }],
      ["no payout", { payout: null }],
    ])("is not offered with %s", (_label, overrides) => {
      const row = buildSettlementRow({
        ...approvedOnOpenInvoice,
        ...overrides,
      });

      expect(row.releasableBeforePaid).toBe(false);
    });
  });

  it("passes the gate and still carries the date while the invoice funds are pending", () => {
    const fundsAvailableAt = new Date("2999-01-01T00:00:00.000Z");
    const row = buildSettlementRow({
      ...baseInput,
      deliverable: { id: "del_1", status: "approved" },
      payout: {
        id: "po_1",
        stripeTransferId: null,
        transferAmount: null,
        transferAmountReversed: null,
        transferCurrency: null,
        selfBilling: "pending",
        selfBilledUrl: null,
        selfBilledNumber: null,
      },
      invoiceStatus: "paid",
      invoiceFundsAvailableAt: fundsAvailableAt,
    });

    expect(row.eligible).toBe(true);
    expect(row.invoicePaid).toBe(true);
    expect(row.fundsAvailableAt).toEqual(fundsAvailableAt);
  });

  it("normalizes payoutMode to auto only when the raw value is exactly auto", () => {
    expect(
      buildSettlementRow({ ...baseInput, payoutMode: "auto" }).payoutMode,
    ).toBe("auto");
    expect(
      buildSettlementRow({ ...baseInput, payoutMode: "manual" }).payoutMode,
    ).toBe("manual");
    expect(
      buildSettlementRow({ ...baseInput, payoutMode: "" }).payoutMode,
    ).toBe("manual");
  });

  it("computes estimatedCents from the fx rate, and leaves it null without one", () => {
    const withoutRate = buildSettlementRow({
      ...baseInput,
      creatorCurrency: "eur",
      fxRate: null,
    });
    expect(withoutRate.estimatedCents).toBeNull();

    const withRate = buildSettlementRow({
      ...baseInput,
      amountCents: 10_000,
      campaignCurrency: "usd",
      creatorCurrency: "eur",
      fxRate: 0.9,
    });
    expect(withRate.estimatedCents).toBe(9_000);
  });

  it("shapes tracked-link and click data from a single raw trackedLink input", () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "https://egg.example");

    const row = buildSettlementRow({
      ...baseInput,
      trackedLink: {
        slug: "abc12345",
        destinationUrl: "https://brand.example/post",
        clickCount: 10,
        filteredClickCount: 7,
      },
    });

    expect(row.trackedLink).toEqual({
      slug: "abc12345",
      destinationUrl: "https://brand.example/post",
      shortUrl: "https://egg.example/abc12345",
    });
    expect(row.clicks).toEqual({ tracked: true, clicks: 7, excluded: 3 });
  });

  it("carries the deliverable, deadline, overdue flag, and createdAt through", () => {
    const createdAt = new Date("2026-01-05T00:00:00.000Z");
    const deadline = new Date("2026-01-10T00:00:00.000Z");
    const row = buildSettlementRow({
      ...baseInput,
      deliverable: {
        id: "del_1",
        status: "pending",
        deadline,
        publishedUrl: null,
      },
      today: new Date("2026-01-11T12:00:00.000Z"),
      createdAt,
    });

    expect(row.deliverable).toEqual({
      id: "del_1",
      status: "pending",
      deadline,
      overdue: true,
    });
    expect(row.createdAt).toBe(createdAt);
  });

  it("shapes the payout, including a transfer url derived from the transfer id", () => {
    const row = buildSettlementRow({
      ...baseInput,
      payout: {
        id: "po_1",
        stripeTransferId: "tr_1",
        transferAmount: 5_000,
        transferAmountReversed: 1_000,
        transferCurrency: "usd",
        selfBilling: "issued",
        selfBilledUrl: "https://stripe.example/invoice",
        selfBilledNumber: "INV-1",
      },
    });

    expect(row.payout).toMatchObject({
      id: "po_1",
      transferId: "tr_1",
      transferAmount: 5_000,
      transferAmountReversed: 1_000,
      transferCurrency: "usd",
      selfBilling: "issued",
      selfBilledUrl: "https://stripe.example/invoice",
      selfBilledNumber: "INV-1",
    });
    expect(row.payout?.transferUrl).toContain("tr_1");
  });

  it("has no transfer url when the payout has not released yet", () => {
    const row = buildSettlementRow({
      ...baseInput,
      payout: {
        id: "po_1",
        stripeTransferId: null,
        transferAmount: null,
        transferAmountReversed: null,
        transferCurrency: null,
        selfBilling: "pending",
        selfBilledUrl: null,
        selfBilledNumber: null,
      },
    });

    expect(row.payout?.transferUrl).toBeNull();
  });

  it("is eligible only once releasablePayoutGate's conditions are met", () => {
    const eligible = buildSettlementRow({
      ...baseInput,
      deliverable: { id: "del_1", status: "approved" },
      payout: {
        id: "po_1",
        stripeTransferId: null,
        transferAmount: null,
        transferAmountReversed: null,
        transferCurrency: null,
        selfBilling: "pending",
        selfBilledUrl: null,
        selfBilledNumber: null,
      },
      invoiceStatus: "paid",
    });
    expect(eligible.eligible).toBe(true);

    const notApproved = buildSettlementRow({
      ...baseInput,
      deliverable: { id: "del_1", status: "pending" },
      payout: {
        id: "po_1",
        stripeTransferId: null,
        transferAmount: null,
        transferAmountReversed: null,
        transferCurrency: null,
        selfBilling: "pending",
        selfBilledUrl: null,
        selfBilledNumber: null,
      },
      invoiceStatus: "paid",
    });
    expect(notApproved.eligible).toBe(false);

    expect(buildSettlementRow(baseInput).eligible).toBe(false);
  });

  it("derives invoicePaid from the invoice status", () => {
    expect(
      buildSettlementRow({ ...baseInput, invoiceStatus: "paid" }).invoicePaid,
    ).toBe(true);
    expect(
      buildSettlementRow({ ...baseInput, invoiceStatus: "open" }).invoicePaid,
    ).toBe(false);
    expect(
      buildSettlementRow({ ...baseInput, invoiceStatus: null }).invoicePaid,
    ).toBe(false);
  });
});
