import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    campaign: { findUnique: vi.fn(), updateMany: vi.fn() },
    payout: { create: vi.fn() },
  },
}));

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/deliverables/db", () => ({
  ensureDeliverablesForCampaign: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  createInvoiceRecord: vi.fn(),
}));

vi.mock("@/features/invoices/stripe", () => ({
  createStripeInvoice: vi.fn(),
  extractStripeInvoiceFields: vi.fn(() => ({
    stripeInvoiceStatus: "draft",
    stripeInvoiceAmountDue: 0,
    stripeInvoiceFinalizedAt: null,
  })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  activateCampaign,
  type CampaignWithRelations,
  checkPreconditions,
} from "@/features/campaigns/activate";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { ensureDeliverablesForCampaign } from "@/features/deliverables/db";
import { createInvoiceRecord } from "@/features/invoices/db";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { db } from "@/lib/prisma";

function buildCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    brandId: "br_1",
    name: "Spring Drop",
    referenceId: "REF-1",
    currency: "EUR",
    status: "draft",
    platformFeeAmount: 0,
    brand: {
      id: "br_1",
      stripeCustomerId: "cus_1",
      paymentTerms: 30,
      autoFinalizeInvoices: false,
      organization: { name: "Acme" },
    },
    lineItems: [
      {
        id: "li_1",
        amount: 50_000,
        creatorId: "cr_1",
        creator: {
          id: "cr_1",
          stripeAccountId: "acct_1",
          organization: { name: "Cool Creator" },
        },
      },
    ],
    ...overrides,
  };
}

function happyPath() {
  vi.mocked(getCreatorStripeAccount).mockResolvedValue({
    isVerified: true,
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    currentlyDue: [],
  });
  vi.mocked(createStripeInvoice).mockResolvedValue({
    id: "in_1",
    status: "draft",
  } as never);
  vi.mocked(createInvoiceRecord).mockResolvedValue({
    id: "inv_1",
    stripeInvoiceId: "in_1",
  } as never);
  vi.mocked(db.campaign.updateMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(db.payout.create).mockResolvedValue({} as never);
  vi.mocked(ensureDeliverablesForCampaign).mockResolvedValue(0);
}

const opts = { autoFinalize: false, dueDate: new Date("2026-06-20") };

describe("activateCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fails when the campaign does not exist", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(null);
    const result = await activateCampaign("missing", opts);
    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(createStripeInvoice).not.toHaveBeenCalled();
  });

  it("fails when the campaign is not in draft status", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign({ status: "active" }) as never,
    );
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("active"),
    });
    expect(createStripeInvoice).not.toHaveBeenCalled();
  });

  it("fails when no line items are attached", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign({ lineItems: [] }) as never,
    );
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("line item");
    }
  });

  it("fails when the brand has no Stripe customer set up", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign({
        brand: { ...buildCampaign().brand, stripeCustomerId: null },
      }) as never,
    );
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("Stripe customer");
    }
  });

  it("fails when a creator is not Stripe-verified", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign() as never,
    );
    vi.mocked(getCreatorStripeAccount).mockResolvedValue({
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
        idempotencyKey: "campaign-cmp_1-activation-invoice",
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

  it("runs the deliverable safety net before flipping status", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();
    vi.mocked(ensureDeliverablesForCampaign).mockResolvedValue(1);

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
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign() as never,
    );
    happyPath();
    vi.mocked(db.campaign.updateMany).mockResolvedValue({ count: 0 } as never);

    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("another request"),
    });
  });

  it("throws when the Stripe invoice succeeded but the DB record persist fails", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(
      buildCampaign() as never,
    );
    happyPath();
    vi.mocked(createInvoiceRecord).mockRejectedValue(new Error("DB down"));

    await expect(activateCampaign("cmp_1", opts)).rejects.toThrow("DB down");
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });
});

describe("checkPreconditions", () => {
  function campaign(overrides: Record<string, unknown> = {}) {
    return buildCampaign(overrides) as unknown as CampaignWithRelations;
  }

  function lineItem(amount: number, id = "li_x") {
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

  it("passes with one line item, a Stripe customer, and a positive total", () => {
    expect(checkPreconditions(campaign())).toEqual({
      kind: "continue",
      totalAmountCents: 50_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("requires at least one line item", () => {
    expect(checkPreconditions(campaign({ lineItems: [] }))).toEqual({
      kind: "failed",
      reason: "Campaign needs at least one creator line item before activation",
    });
  });

  it("checks the line item count before the Stripe customer", () => {
    const result = checkPreconditions(
      campaign({
        lineItems: [],
        brand: { ...buildCampaign().brand, stripeCustomerId: null },
      }),
    );
    expect(result).toMatchObject({
      reason: expect.stringContaining("line item"),
    });
  });

  it("requires the brand to have a Stripe customer", () => {
    expect(
      checkPreconditions(
        campaign({
          brand: { ...buildCampaign().brand, stripeCustomerId: null },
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
        campaign({ brand: { ...buildCampaign().brand, stripeCustomerId: "" } }),
      ),
    ).toMatchObject({
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });
  });

  it("sums every line item and adds the platform fee", () => {
    expect(
      checkPreconditions(
        campaign({
          lineItems: [lineItem(50_000, "li_1"), lineItem(25_000, "li_2")],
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
        campaign({ lineItems: [lineItem(0)], platformFeeAmount: 1_000 }),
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
        campaign({ lineItems: [lineItem(0)], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });

  it("rejects a negative total even with a positive fee", () => {
    expect(
      checkPreconditions(
        campaign({ lineItems: [lineItem(-5_000)], platformFeeAmount: 1_000 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });
});
