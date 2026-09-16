import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/deliverables/db", () => ({
  ensureDeliverablesForCampaign: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  countInvoicesForCampaign: vi.fn(),
  createInvoiceRecord: vi.fn(),
}));

vi.mock("@/features/invoices/stripe", () => ({
  createStripeInvoice: vi.fn(),
  extractStripeInvoiceFields: vi.fn(() => ({
    stripeInvoiceStatus: "open",
    stripeInvoiceAmountDue: 0,
    stripeInvoiceFinalizedAt: null,
  })),
}));

vi.mock("@/lib/logger");

vi.mock("@/lib/nl-vat-tax-rate", () => ({
  ensureNlVatTaxRate: vi.fn(),
}));

import {
  activateCampaign,
  type CampaignWithRelations,
  checkPreconditions,
} from "@/features/campaigns/activate";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { ensureDeliverablesForCampaign } from "@/features/deliverables/db";
import {
  countInvoicesForCampaign,
  createInvoiceRecord,
} from "@/features/invoices/db";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function buildBrand(overrides: Record<string, unknown> = {}) {
  return {
    id: "br_1",
    stripeCustomerId: "cus_1",
    paymentTerms: 30,
    billingAddress: null,
    organization: { name: "Acme" },
    ...overrides,
  };
}

function buildLineItem(amount = 50_000, id = "li_x") {
  return {
    id,
    amount,
    creatorId: "cr_1",
    creator: {
      id: "cr_1",
      stripeAccountId: "acct_1",
      organization: { name: "Cool Creator" },
    },
  };
}

function buildCampaign(
  overrides: Record<string, unknown> = {},
): CampaignWithRelations {
  return {
    id: "cmp_1",
    brandId: "br_1",
    name: "Spring Drop",
    referenceId: "REF-1",
    currency: "EUR",
    status: "draft",
    platformFeeAmount: 0,
    brand: buildBrand(),
    lineItems: [buildLineItem(50_000, "li_1")],
    ...overrides,
  } as unknown as CampaignWithRelations;
}

function happyPath() {
  resolve(countInvoicesForCampaign, 0);
  resolve(getCreatorStripeAccount, {
    isVerified: true,
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    currentlyDue: [],
  });
  resolve(createStripeInvoice, {
    id: "in_1",
    status: "open",
  });
  resolve(createInvoiceRecord, {
    id: "inv_1",
    stripeInvoiceId: "in_1",
  });
  resolve(db.campaign.updateMany, { count: 1 });
  resolve(db.payout.create, {});
  resolve(ensureDeliverablesForCampaign, 0);
}

const opts = { dueDate: new Date("2026-06-20") };

describe("activateCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fails when the campaign does not exist", async () => {
    resolve(db.campaign.findUnique, null);
    const result = await activateCampaign("missing", opts);
    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(createStripeInvoice).not.toHaveBeenCalled();
  });

  it("fails when the campaign is not in draft status", async () => {
    resolve(db.campaign.findUnique, buildCampaign({ status: "active" }));
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("active"),
    });
    expect(createStripeInvoice).not.toHaveBeenCalled();
  });

  it("activates a fee-only campaign with zero line items", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(
        buildCampaign({ lineItems: [], platformFeeAmount: 10_000 }) as never,
      )
      .mockResolvedValueOnce(
        buildCampaign({
          lineItems: [],
          platformFeeAmount: 10_000,
          status: "active",
        }) as never,
      );
    happyPath();

    const result = await activateCampaign("cmp_1", opts);

    expect(result.kind).toBe("activated");
    expect(createStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 10_000 }),
    );
    expect(db.payout.create).not.toHaveBeenCalled();
  });

  it("fails when the brand has no Stripe customer set up", async () => {
    resolve(
      db.campaign.findUnique,
      buildCampaign({
        brand: buildBrand({ stripeCustomerId: null }),
      }),
    );
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("Stripe customer");
    }
  });

  it("fails when a creator is not Stripe-verified", async () => {
    resolve(db.campaign.findUnique, buildCampaign());
    resolve(getCreatorStripeAccount, {
      isVerified: false,
      isMerchantActive: false,
      isRecipientActive: false,
      isDetailsSubmitted: true,
      currentlyDue: ["external_account"],
    });
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("Cool Creator");
    }
    expect(createStripeInvoice).not.toHaveBeenCalled();
  });

  it("activates end-to-end: creates invoice, payouts, and flips status", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();

    const result = await activateCampaign("cmp_1", opts);

    expect(result.kind).toBe("activated");
    expect(createStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "campaign-cmp_1-activation-invoice-0",
        amountCents: 50_000,
      }),
    );
    expect(createInvoiceRecord).toHaveBeenCalledOnce();
    expect(db.payout.create).toHaveBeenCalledOnce();
    expect(ensureDeliverablesForCampaign).toHaveBeenCalledWith("cmp_1");
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "draft" },
      data: { status: "active", activatedAt: expect.any(Date) },
    });
  });

  it("applies the platform's NL VAT tax rate for a Dutch brand", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(
        buildCampaign({
          brand: buildBrand({
            billingAddress: {
              line1: "Damrak 1",
              city: "Amsterdam",
              postalCode: "1012 LG",
              country: "NL",
            },
          }),
        }) as never,
      )
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();
    resolve(ensureNlVatTaxRate, "txr_nl_vat");

    await activateCampaign("cmp_1", opts);

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      inclusive: false,
      idempotencyKey: "platform-nl-vat-tax-rate",
    });
    expect(createStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ taxRateId: "txr_nl_vat" }),
    );
  });

  it("omits a tax rate for a non-Dutch brand", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();

    await activateCampaign("cmp_1", opts);

    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ taxRateId: undefined }),
    );
  });

  it("keys the Stripe invoice on the number of invoices the campaign already has", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();
    resolve(countInvoicesForCampaign, 1);

    await activateCampaign("cmp_1", opts);

    expect(createStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "campaign-cmp_1-activation-invoice-1",
      }),
    );
  });

  it("runs the deliverable safety net before flipping status", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();
    resolve(ensureDeliverablesForCampaign, 1);

    const result = await activateCampaign("cmp_1", opts);

    expect(result.kind).toBe("activated");
    expect(ensureDeliverablesForCampaign).toHaveBeenCalledWith("cmp_1");
    const ensureOrder = vi.mocked(ensureDeliverablesForCampaign).mock
      .invocationCallOrder[0];
    const flipOrder = vi.mocked(db.campaign.updateMany).mock
      .invocationCallOrder[0];
    expect(ensureOrder).toBeLessThan(flipOrder);
  });

  it("fails when the atomic flip loses the race (another request activated first)", async () => {
    resolve(db.campaign.findUnique, buildCampaign());
    happyPath();
    resolve(db.campaign.updateMany, { count: 0 });

    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("another request"),
    });
  });

  it("throws when the Stripe invoice succeeded but the DB record persist fails", async () => {
    resolve(db.campaign.findUnique, buildCampaign());
    happyPath();
    vi.mocked(createInvoiceRecord).mockRejectedValue(new Error("DB down"));

    await expect(activateCampaign("cmp_1", opts)).rejects.toThrow("DB down");
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });
});

describe("checkPreconditions", () => {
  it("passes with one line item, a Stripe customer, and a positive total", () => {
    expect(checkPreconditions(buildCampaign())).toEqual({
      kind: "continue",
      totalAmountCents: 50_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("passes with zero line items and a positive platform fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 5_000 }),
      ),
    ).toEqual({
      kind: "continue",
      totalAmountCents: 5_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("requires the brand to have a Stripe customer", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          brand: buildBrand({ stripeCustomerId: null }),
        }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });
  });

  it("treats an empty-string Stripe customer id as missing", () => {
    expect(
      checkPreconditions(
        buildCampaign({ brand: buildBrand({ stripeCustomerId: "" }) }),
      ),
    ).toMatchObject({
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });
  });

  it("sums every line item and adds the platform fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [
            buildLineItem(50_000, "li_1"),
            buildLineItem(25_000, "li_2"),
          ],
          platformFeeAmount: 7_500,
        }),
      ),
    ).toEqual({
      kind: "continue",
      totalAmountCents: 82_500,
      stripeCustomerId: "cus_1",
    });
  });

  it("counts the platform fee towards the positive-total check", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [buildLineItem(0)],
          platformFeeAmount: 1_000,
        }),
      ),
    ).toEqual({
      kind: "continue",
      totalAmountCents: 1_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("rejects a zero total", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [buildLineItem(0)], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });

  it("rejects an entirely empty campaign via the total check, not a line item count", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });

  it("rejects a negative total even with a positive fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [buildLineItem(-5_000)],
          platformFeeAmount: 1_000,
        }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });
});
