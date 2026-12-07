import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/db", () => ({
  getCampaignForDraftInvoice: vi.fn(),
}));
vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));
vi.mock("@/features/invoices/db", () => ({
  createInvoiceRecord: vi.fn(),
  getLatestInvoiceForCampaign: vi.fn(),
}));
vi.mock("@/features/invoices/stripe", () => ({
  createStripeDraftInvoice: vi.fn(),
  finalizeAndSendStripeInvoice: vi.fn(),
  extractStripeInvoiceFields: vi.fn(() => ({
    stripeInvoiceStatus: "open",
    stripeInvoiceAmountDue: 50_000,
  })),
}));
vi.mock("@/features/invoices/sync", () => ({
  syncInvoiceFromStripe: vi.fn(),
}));
vi.mock("@/features/payouts/db", () => ({
  hasReleasedPayoutForCampaign: vi.fn(),
}));
vi.mock("@/lib/nl-vat-tax-rate", () => ({ ensureNlVatTaxRate: vi.fn() }));

import type { DraftInvoiceCampaign } from "@/features/campaigns/db";
import { getCampaignForDraftInvoice } from "@/features/campaigns/db";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";
import { issueReplacementInvoice } from "@/features/campaigns/replacement-invoice";
import {
  createInvoiceRecord,
  getLatestInvoiceForCampaign,
} from "@/features/invoices/db";
import {
  createStripeDraftInvoice,
  finalizeAndSendStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { hasReleasedPayoutForCampaign } from "@/features/payouts/db";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { resolve } from "@/test/helpers";

function buildCampaign(
  overrides: Record<string, unknown> = {},
  brand: Record<string, unknown> = {},
): DraftInvoiceCampaign {
  return {
    id: "cmp_1",
    brandId: "br_1",
    currency: "EUR",
    name: "Spring Drop",
    referenceId: "REF-1",
    platformFeeAmount: 0,
    paymentTermsDays: null,
    status: "active",
    archivedAt: null,
    brand: {
      stripeCustomerId: "cus_1",
      billingAddress: { country: "NL" },
      taxId: null,
      paymentTerms: 14,
      ...brand,
    },
    lineItems: [
      { amount: 50_000, creator: { taxIdTypes: [], taxCountry: null } },
    ],
    ...overrides,
  } as unknown as DraftInvoiceCampaign;
}

function setup({
  campaign = buildCampaign(),
  latestStatus = "void",
  released = true,
}: {
  campaign?: DraftInvoiceCampaign;
  latestStatus?: string;
  released?: boolean;
} = {}) {
  const latest = {
    id: "inv_old",
    stripeInvoiceId: "in_old",
    stripeInvoiceStatus: latestStatus,
  };
  resolve(getCampaignForDraftInvoice, campaign);
  resolve(getLatestInvoiceForCampaign, latest);
  resolve(syncInvoiceFromStripe, latest);
  resolve(hasReleasedPayoutForCampaign, released);
  resolve(ensureNlVatTaxRate, "txr_nl");
  resolve(createStripeDraftInvoice, { id: "in_new", status: "draft" });
  resolve(finalizeAndSendStripeInvoice, { id: "in_new", status: "open" });
  resolve(createInvoiceRecord, { id: "inv_new", stripeInvoiceId: "in_new" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("canIssueReplacementInvoice", () => {
  const ok = {
    status: "active",
    archived: false,
    hasReleasedPayout: true,
    latestInvoiceStatus: "void",
  };

  it("allows an active, unarchived campaign with a released payout and a void or uncollectible latest invoice", () => {
    expect(canIssueReplacementInvoice(ok)).toEqual({ ok: true });
    expect(
      canIssueReplacementInvoice({
        ...ok,
        latestInvoiceStatus: "uncollectible",
      }),
    ).toEqual({ ok: true });
  });

  it.each([
    ["draft", { status: "draft" }],
    ["completed", { status: "completed" }],
    ["cancelled", { status: "cancelled" }],
    ["archived", { archived: true }],
    ["no released payout", { hasReleasedPayout: false }],
    ["no invoice", { latestInvoiceStatus: null }],
    ["draft invoice", { latestInvoiceStatus: "draft" }],
    ["open invoice", { latestInvoiceStatus: "open" }],
    ["paid invoice", { latestInvoiceStatus: "paid" }],
  ])("refuses a %s campaign", (_name, patch) => {
    const result = canIssueReplacementInvoice({ ...ok, ...patch });
    expect(result.ok).toBe(false);
  });
});

describe("issueReplacementInvoice", () => {
  it("creates, finalizes and sends with keys scoped to the voided invoice, then records and reconciles", async () => {
    setup();

    const result = await issueReplacementInvoice("cmp_1");

    expect(result).toEqual({
      kind: "issued",
      invoice: { id: "inv_new", stripeInvoiceId: "in_new" },
    });
    expect(createStripeDraftInvoice).toHaveBeenCalledWith(
      {
        stripeCustomerId: "cus_1",
        currency: "EUR",
        description: "Spring Drop",
        amountCents: 50_000,
        reference: "REF-1",
        daysUntilDue: 14,
        taxRateId: "txr_nl",
        footer: undefined,
      },
      "campaign-cmp_1-replacement-inv_old",
    );
    expect(finalizeAndSendStripeInvoice).toHaveBeenCalledWith(
      "in_new",
      expect.any(Date),
      "campaign-cmp_1-replacement-inv_old",
    );
    expect(createInvoiceRecord).toHaveBeenCalledWith({
      stripeInvoiceId: "in_new",
      brandId: "br_1",
      campaignId: "cmp_1",
      currency: "EUR",
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 50_000,
    });
    const order = (fn: unknown) =>
      vi.mocked(fn as () => void).mock.invocationCallOrder[0];
    expect(order(createStripeDraftInvoice)).toBeLessThan(
      order(finalizeAndSendStripeInvoice),
    );
    expect(order(finalizeAndSendStripeInvoice)).toBeLessThan(
      order(createInvoiceRecord),
    );
    expect(order(createInvoiceRecord)).toBeLessThan(order(reconcileCampaign));
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("a replacement invoice above the limit is refused before Stripe is called", async () => {
    setup({
      campaign: buildCampaign({
        lineItems: [
          { amount: 90_000_000, creator: { taxIdTypes: [], taxCountry: null } },
        ],
      }),
    });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason: "Invoice total can be at most 999,999.99",
    });
    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(createInvoiceRecord).not.toHaveBeenCalled();
  });

  it("applies the reverse charge footer and no VAT rate for a non-Dutch EU brand", async () => {
    setup({
      campaign: buildCampaign(
        {},
        { billingAddress: { country: "DE" }, taxId: "DE123456789" },
      ),
    });

    await issueReplacementInvoice("cmp_1");

    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRateId: undefined,
        footer: expect.stringContaining("DE123456789"),
      }),
      "campaign-cmp_1-replacement-inv_old",
    );
  });

  it("refuses a reverse charge brand without a valid EU VAT ID before any Stripe call", async () => {
    setup({
      campaign: buildCampaign(
        {},
        { billingAddress: { country: "DE" }, taxId: null },
      ),
    });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result.kind).toBe("failed");
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("gates on the invoice status re-read from Stripe, not the stored row", async () => {
    setup();
    resolve(syncInvoiceFromStripe, {
      id: "inv_old",
      stripeInvoiceId: "in_old",
      stripeInvoiceStatus: "paid",
    });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result.kind).toBe("failed");
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("refuses without a released payout and makes no Stripe create", async () => {
    setup({ released: false });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason: expect.stringContaining("released"),
    });
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses an archived campaign", async () => {
    setup({ campaign: buildCampaign({ archivedAt: new Date() }) });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result.kind).toBe("failed");
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses a brand without a Stripe customer", async () => {
    setup({ campaign: buildCampaign({}, { stripeCustomerId: null }) });

    const result = await issueReplacementInvoice("cmp_1");

    expect(result.kind).toBe("failed");
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses an unknown campaign", async () => {
    resolve(getCampaignForDraftInvoice, null);

    expect(await issueReplacementInvoice("cmp_x")).toEqual({
      kind: "failed",
      reason: "Campaign not found",
    });
  });
});
