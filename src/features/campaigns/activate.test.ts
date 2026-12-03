import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/deliverables/db", () => ({
  ensureDeliverablesForCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/draft-invoice", () => ({
  ensureDraftInvoice: vi.fn(),
  isStripeDraftInvoiceError: vi.fn(() => false),
}));

vi.mock("@/features/invoices/db", () => ({
  getLiveInvoiceForCampaign: vi.fn(),
  updateInvoiceStripeFields: vi.fn(),
}));

vi.mock("@/features/invoices/stripe", () => ({
  finalizeAndSendStripeInvoice: vi.fn(),
  getStripeInvoice: vi.fn(),
  extractStripeInvoiceFields: vi.fn(() => ({
    stripeInvoiceStatus: "open",
    stripeInvoiceAmountDue: 0,
    stripeInvoiceFinalizedAt: null,
  })),
}));

vi.mock("@/lib/logger");

import {
  activateCampaign,
  type CampaignWithRelations,
  checkPreconditions,
  issueCampaignInvoice,
} from "@/features/campaigns/activate";
import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { ensureDeliverablesForCampaign } from "@/features/deliverables/db";
import {
  getLiveInvoiceForCampaign,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
  getStripeInvoice,
} from "@/features/invoices/stripe";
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

function buildDraftInvoiceCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    brandId: "br_1",
    currency: "EUR",
    name: "Spring Drop",
    referenceId: "REF-1",
    platformFeeAmount: 0,
    status: "draft",
    brand: {
      stripeCustomerId: "cus_1",
      billingAddress: null,
      paymentTerms: 30,
    },
    lineItems: [{ amount: 50_000, creator: null }],
    ...overrides,
  };
}

function buildInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_1",
    stripeInvoiceStatus: "draft",
    ...overrides,
  };
}

function happyPath() {
  resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
  resolve(ensureDraftInvoice, {
    kind: "synced",
    invoice: buildInvoice(),
  });
  resolve(finalizeAndSendStripeInvoice, { id: "in_1", status: "open" });
  resolve(updateInvoiceStripeFields, {
    id: "inv_1",
    stripeInvoiceId: "in_1",
    stripeInvoiceStatus: "open",
  });
  resolve(getCreatorStripeAccount, {
    isVerified: true,
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    currentlyDue: [],
  });
  resolve(db.payout.updateMany, { count: 0 });
  resolve(db.payout.findMany, []);
  resolve(db.payout.create, {});
  resolve(ensureDeliverablesForCampaign, 0);
  resolve(db.campaign.updateMany, { count: 1 });
}

const opts = { dueDate: new Date("2026-06-20") };

describe("issueCampaignInvoice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fails when the campaign does not exist", async () => {
    resolve(db.campaign.findUnique, null);
    const result = await issueCampaignInvoice("missing", opts.dueDate);
    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses to finalize a non-Dutch EU brand without a VAT ID", async () => {
    resolve(
      db.campaign.findUnique,
      buildDraftInvoiceCampaign({
        brand: {
          stripeCustomerId: "cus_1",
          billingAddress: { country: "DE" },
          taxId: null,
          paymentTerms: 30,
        },
      }),
    );
    resolve(ensureDraftInvoice, { kind: "synced", invoice: buildInvoice() });

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(result).toEqual({
      kind: "failed",
      reason:
        "Add the brand's EU VAT ID in its billing settings before invoicing. Reverse charge needs it.",
    });
    expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
  });

  it("finalizes a non-Dutch EU brand that has a VAT ID", async () => {
    resolve(
      db.campaign.findUnique,
      buildDraftInvoiceCampaign({
        brand: {
          stripeCustomerId: "cus_1",
          billingAddress: { country: "DE" },
          taxId: "DE123456789",
          paymentTerms: 30,
        },
      }),
    );
    resolve(ensureDraftInvoice, { kind: "synced", invoice: buildInvoice() });
    resolve(finalizeAndSendStripeInvoice, { id: "in_1", status: "open" });
    resolve(updateInvoiceStripeFields, { id: "inv_1" });

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(result.kind).toBe("issued");
    expect(finalizeAndSendStripeInvoice).toHaveBeenCalledTimes(1);
  });

  it("returns the failed result from ensureDraftInvoice without finalizing", async () => {
    resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "This brand has no Stripe customer yet.",
    });

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(result).toEqual({
      kind: "failed",
      reason: "This brand has no Stripe customer yet.",
    });
    expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
  });

  it("maps a thrown Stripe draft invoice error to a failed result", async () => {
    resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
    vi.mocked(ensureDraftInvoice).mockRejectedValue(
      new Error("Stripe could not save the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(result).toEqual({
      kind: "failed",
      reason: "Stripe could not save the draft invoice: Stripe is down",
    });
    expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
  });

  it("rethrows a non-Stripe error from ensureDraftInvoice", async () => {
    resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
    vi.mocked(ensureDraftInvoice).mockRejectedValue(new Error("DB down"));
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(false);

    await expect(issueCampaignInvoice("cmp_1", opts.dueDate)).rejects.toThrow(
      "DB down",
    );
  });

  it("finalizes and sends a draft invoice, then persists the Stripe fields", async () => {
    resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
    resolve(ensureDraftInvoice, {
      kind: "synced",
      invoice: buildInvoice({ stripeInvoiceStatus: "draft" }),
    });
    resolve(finalizeAndSendStripeInvoice, { id: "in_1", status: "open" });
    resolve(updateInvoiceStripeFields, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "open",
    });

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(finalizeAndSendStripeInvoice).toHaveBeenCalledWith(
      "in_1",
      opts.dueDate,
      "invoice-inv_1-finalize",
    );
    expect(extractStripeInvoiceFields).toHaveBeenCalledWith({
      id: "in_1",
      status: "open",
    });
    expect(updateInvoiceStripeFields).toHaveBeenCalledWith(
      "inv_1",
      expect.objectContaining({ stripeInvoiceStatus: "open" }),
    );
    expect(result).toEqual({
      kind: "issued",
      invoice: {
        id: "inv_1",
        stripeInvoiceId: "in_1",
        stripeInvoiceStatus: "open",
      },
    });
  });

  it("skips finalizing when the ensured invoice already left the draft state", async () => {
    resolve(db.campaign.findUnique, buildDraftInvoiceCampaign());
    resolve(ensureDraftInvoice, {
      kind: "synced",
      invoice: buildInvoice({ stripeInvoiceStatus: "open" }),
    });

    const result = await issueCampaignInvoice("cmp_1", opts.dueDate);

    expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
    expect(updateInvoiceStripeFields).not.toHaveBeenCalled();
    expect(result).toEqual({
      kind: "issued",
      invoice: buildInvoice({ stripeInvoiceStatus: "open" }),
    });
  });
});

describe("activateCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.campaign.updateMany, { count: 1 });
  });

  it("fails when the campaign does not exist", async () => {
    resolve(db.campaign.findUnique, null);
    const result = await activateCampaign("missing", opts);
    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("fails when the campaign is not in draft status", async () => {
    resolve(db.campaign.findUnique, buildCampaign({ status: "active" }));
    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("active"),
    });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses a fee-only campaign with zero line items before touching Stripe", async () => {
    resolve(
      db.campaign.findUnique,
      buildCampaign({ lineItems: [], platformFeeAmount: 10_000 }),
    );

    const result = await activateCampaign("cmp_1", opts);

    expect(result).toEqual({
      kind: "failed",
      reason: "Add at least one creator line item to activate",
    });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(db.payout.create).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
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
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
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
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("fails and does not flip status when issuing the invoice fails", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never);
    resolve(getCreatorStripeAccount, {
      isVerified: true,
      isMerchantActive: true,
      isRecipientActive: true,
      isDetailsSubmitted: true,
      currentlyDue: [],
    });
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "Stripe could not save the draft invoice",
    });

    const result = await activateCampaign("cmp_1", opts);

    expect(result).toEqual({
      kind: "failed",
      reason: "Stripe could not save the draft invoice",
    });
    expect(db.campaign.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "active" }),
      }),
    );
  });

  it("activates end-to-end: issues the invoice, seeds payouts, and flips status", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();

    const result = await activateCampaign("cmp_1", opts);

    expect(result.kind).toBe("activated");
    expect(ensureDraftInvoice).toHaveBeenCalledOnce();
    expect(finalizeAndSendStripeInvoice).toHaveBeenCalledWith(
      "in_1",
      opts.dueDate,
      "invoice-inv_1-finalize",
    );
    expect(db.payout.create).toHaveBeenCalledOnce();
    expect(db.payout.create).toHaveBeenCalledWith({
      data: { campaignId: "cmp_1", lineItemId: "li_1", currency: "EUR" },
    });
    expect(ensureDeliverablesForCampaign).toHaveBeenCalledWith("cmp_1");
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "draft" },
      data: {
        status: "active",
        activatedAt: expect.any(Date),
        activationStartedAt: null,
      },
    });
  });

  it("reuses an already-open invoice without finalizing again", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
    happyPath();
    resolve(ensureDraftInvoice, {
      kind: "synced",
      invoice: buildInvoice({ stripeInvoiceStatus: "open" }),
    });

    const result = await activateCampaign("cmp_1", opts);

    expect(result.kind).toBe("activated");
    expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
  });

  it("runs the deliverable safety net before flipping status", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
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
      .invocationCallOrder[1];
    expect(ensureOrder).toBeLessThan(flipOrder);
  });

  it("fails when the atomic flip loses the race (another request activated first)", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
      .mockResolvedValueOnce(buildCampaign() as never);
    happyPath();
    vi.mocked(db.campaign.updateMany)
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValue({ count: 0 });

    const result = await activateCampaign("cmp_1", opts);
    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("another request"),
    });
  });

  describe("activation guards", () => {
    beforeEach(() => {
      vi.mocked(db.campaign.findUnique).mockReset();
      vi.mocked(finalizeAndSendStripeInvoice).mockReset();
    });

    function draftInvoiceRow() {
      return { id: "inv_1", stripeInvoiceId: "in_1" };
    }

    function arrangeHappyPath() {
      vi.mocked(db.campaign.findUnique)
        .mockResolvedValueOnce(buildCampaign() as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(buildCampaign() as never)
        .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);
      happyPath();
      resolve(getLiveInvoiceForCampaign, draftInvoiceRow());
      resolve(getStripeInvoice, { id: "in_1", status: "draft" });
    }

    it.each(["open", "paid", "uncollectible"])(
      "refuses when the Stripe invoice is already %s and never finalizes",
      async (status) => {
        arrangeHappyPath();
        resolve(getStripeInvoice, { id: "in_1", status });

        const result = await activateCampaign("cmp_1", opts);

        expect(result).toEqual({
          kind: "failed",
          reason: `The brand invoice in Stripe is no longer a draft (status: ${status}). Void it in Stripe or create a new draft before activating.`,
        });
        expect(getStripeInvoice).toHaveBeenCalledWith("in_1");
        expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
        expect(ensureDraftInvoice).not.toHaveBeenCalled();
        expect(db.payout.create).not.toHaveBeenCalled();
      },
    );

    it("reads the live Stripe status before finalizing a draft", async () => {
      arrangeHappyPath();

      const result = await activateCampaign("cmp_1", opts);

      expect(result.kind).toBe("activated");
      const readOrder = vi.mocked(getStripeInvoice).mock.invocationCallOrder[0];
      const finalizeOrder = vi.mocked(finalizeAndSendStripeInvoice).mock
        .invocationCallOrder[0];
      expect(readOrder).toBeLessThan(finalizeOrder);
    });

    it("claims the campaign before any Stripe call", async () => {
      arrangeHappyPath();

      await activateCampaign("cmp_1", opts);

      const claim = vi.mocked(db.campaign.updateMany).mock.calls[0][0];
      expect(claim).toEqual({
        where: {
          id: "cmp_1",
          status: "draft",
          OR: [
            { activationStartedAt: null },
            { activationStartedAt: { isSet: false } },
            { activationStartedAt: { lt: expect.any(Date) } },
          ],
        },
        data: { activationStartedAt: expect.any(Date) },
      });
      const claimOrder = vi.mocked(db.campaign.updateMany).mock
        .invocationCallOrder[0];
      expect(claimOrder).toBeLessThan(
        vi.mocked(getCreatorStripeAccount).mock.invocationCallOrder[0],
      );
    });

    it("treats a claim older than ten minutes as abandoned", async () => {
      arrangeHappyPath();

      await activateCampaign("cmp_1", opts);

      const where = vi.mocked(db.campaign.updateMany).mock.calls[0][0]
        ?.where as {
        OR: { activationStartedAt: { lt?: Date } }[];
      };
      const data = vi.mocked(db.campaign.updateMany).mock.calls[0][0]?.data as {
        activationStartedAt: Date;
      };
      const cutoff = where.OR[2].activationStartedAt.lt as Date;
      expect(data.activationStartedAt.getTime() - cutoff.getTime()).toBe(
        10 * 60 * 1000,
      );
    });

    it("refuses when another activation holds a fresh claim and touches nothing", async () => {
      vi.mocked(db.campaign.findUnique).mockResolvedValueOnce(
        buildCampaign() as never,
      );
      resolve(db.campaign.updateMany, { count: 0 });

      const result = await activateCampaign("cmp_1", opts);

      expect(result).toEqual({
        kind: "failed",
        reason: "Activation is already running",
      });
      expect(getCreatorStripeAccount).not.toHaveBeenCalled();
      expect(getStripeInvoice).not.toHaveBeenCalled();
      expect(finalizeAndSendStripeInvoice).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).toHaveBeenCalledTimes(1);
    });

    it("releases its own claim when a creator check fails", async () => {
      vi.mocked(db.campaign.findUnique).mockResolvedValueOnce(
        buildCampaign() as never,
      );
      resolve(db.campaign.updateMany, { count: 1 });
      resolve(getCreatorStripeAccount, {
        isVerified: false,
        isMerchantActive: false,
        isRecipientActive: false,
        isDetailsSubmitted: true,
        currentlyDue: [],
      });

      await activateCampaign("cmp_1", opts);

      const claim = vi.mocked(db.campaign.updateMany).mock.calls[0][0];
      const claimedAt = (claim.data as { activationStartedAt: Date })
        .activationStartedAt;
      expect(db.campaign.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cmp_1", activationStartedAt: claimedAt },
        data: { activationStartedAt: null },
      });
    });

    it("releases its claim when the invoice is no longer a draft", async () => {
      arrangeHappyPath();
      resolve(getStripeInvoice, { id: "in_1", status: "open" });

      await activateCampaign("cmp_1", opts);

      expect(db.campaign.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cmp_1", activationStartedAt: expect.any(Date) },
        data: { activationStartedAt: null },
      });
    });

    it("releases its claim and rethrows when a step throws", async () => {
      arrangeHappyPath();
      vi.mocked(finalizeAndSendStripeInvoice).mockRejectedValue(
        new Error("Stripe is down"),
      );

      await expect(activateCampaign("cmp_1", opts)).rejects.toThrow(
        "Stripe is down",
      );

      expect(db.campaign.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cmp_1", activationStartedAt: expect.any(Date) },
        data: { activationStartedAt: null },
      });
    });
  });

  describe("one payout per line item", () => {
    type StoredPayout = { id: string; lineItemId: string };

    beforeEach(() => {
      vi.mocked(db.campaign.findUnique).mockReset();
      resolve(db.campaign.updateMany, { count: 1 });
    });

    function payoutCollection({ uniqueLineItem }: { uniqueLineItem: boolean }) {
      const payouts: StoredPayout[] = [];
      vi.mocked(db.payout.findMany).mockImplementation((async (args: {
        where: { lineItemId: { in: string[] } };
      }) =>
        payouts.filter((payout) =>
          args.where.lineItemId.in.includes(payout.lineItemId),
        )) as never);
      vi.mocked(db.payout.findFirst).mockImplementation(
        (async (args: { where: { lineItemId: string } }) =>
          payouts.find(
            (payout) => payout.lineItemId === args.where.lineItemId,
          ) ?? null) as never,
      );
      vi.mocked(db.payout.create).mockImplementation((async (args: {
        data: { lineItemId: string };
      }) => {
        await Promise.resolve();
        const { lineItemId } = args.data;
        if (
          uniqueLineItem &&
          payouts.some((payout) => payout.lineItemId === lineItemId)
        ) {
          throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
            meta: { target: "payout_lineItemId_unique" },
          });
        }
        const payout = { id: `po_${payouts.length + 1}`, lineItemId };
        payouts.push(payout);
        return payout;
      }) as never);
      return payouts;
    }

    const twoLineItems = () =>
      buildCampaign({
        lineItems: [
          buildLineItem(50_000, "li_1"),
          buildLineItem(25_000, "li_2"),
        ],
      });

    it("two activations at once leave one payout per line item", async () => {
      happyPath();
      const payouts = payoutCollection({ uniqueLineItem: true });
      vi.mocked(db.campaign.findUnique).mockImplementation((async (args: {
        select?: { brand?: unknown };
      }) =>
        args.select?.brand
          ? buildDraftInvoiceCampaign()
          : twoLineItems()) as never);
      vi.mocked(db.campaign.updateMany)
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      const results = await Promise.all([
        activateCampaign("cmp_1", opts),
        activateCampaign("cmp_1", opts),
      ]);

      expect(results.map((result) => result.kind).sort()).toEqual([
        "activated",
        "failed",
      ]);
      expect(payouts.map((payout) => payout.lineItemId).sort()).toEqual([
        "li_1",
        "li_2",
      ]);
    });

    it("a retry after a failure partway through activation adds no payouts", async () => {
      happyPath();
      const payouts = payoutCollection({ uniqueLineItem: false });
      vi.mocked(db.campaign.findUnique)
        .mockResolvedValueOnce(twoLineItems() as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(twoLineItems() as never)
        .mockResolvedValueOnce(twoLineItems() as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(twoLineItems() as never)
        .mockResolvedValueOnce(twoLineItems() as never);
      vi.mocked(db.campaign.updateMany)
        .mockResolvedValueOnce({ count: 1 })
        .mockRejectedValueOnce(new Error("DB down"))
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 });

      await expect(activateCampaign("cmp_1", opts)).rejects.toThrow("DB down");
      expect(payouts).toHaveLength(2);

      const retried = await activateCampaign("cmp_1", opts);

      expect(retried.kind).toBe("activated");
      expect(payouts.map((payout) => payout.lineItemId).sort()).toEqual([
        "li_1",
        "li_2",
      ]);
    });
  });

  describe("a stale activation", () => {
    beforeEach(() => {
      vi.mocked(db.campaign.findUnique).mockReset();
    });

    it("writes no payouts once another request activated the campaign in another currency", async () => {
      happyPath();
      vi.mocked(db.campaign.findUnique)
        .mockResolvedValueOnce(buildCampaign({ currency: "EUR" }) as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(
          buildCampaign({ status: "active", currency: "USD" }) as never,
        );

      const result = await activateCampaign("cmp_1", opts);

      expect(result).toEqual({
        kind: "failed",
        reason: "Campaign was already activated by another request.",
      });
      expect(db.payout.updateMany).not.toHaveBeenCalled();
      expect(db.payout.create).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "active" }),
        }),
      );
    });

    it("writes no payouts once the campaign was cancelled meanwhile", async () => {
      happyPath();
      vi.mocked(db.campaign.findUnique)
        .mockResolvedValueOnce(buildCampaign() as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(buildCampaign({ status: "cancelled" }) as never);

      const result = await activateCampaign("cmp_1", opts);

      expect(result).toEqual({
        kind: "failed",
        reason: 'Campaign cannot be activated from status "cancelled"',
      });
      expect(db.payout.updateMany).not.toHaveBeenCalled();
      expect(db.payout.create).not.toHaveBeenCalled();
    });

    it("seeds payouts from the line items and currency current right before the flip", async () => {
      happyPath();
      resolve(db.campaign.updateMany, { count: 1 });
      vi.mocked(db.campaign.findUnique)
        .mockResolvedValueOnce(buildCampaign({ currency: "EUR" }) as never)
        .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never)
        .mockResolvedValueOnce(
          buildCampaign({
            currency: "USD",
            lineItems: [buildLineItem(25_000, "li_2")],
          }) as never,
        )
        .mockResolvedValueOnce(buildCampaign({ status: "active" }) as never);

      const result = await activateCampaign("cmp_1", opts);

      expect(result.kind).toBe("activated");
      expect(db.payout.create).toHaveBeenCalledOnce();
      expect(db.payout.create).toHaveBeenCalledWith({
        data: { campaignId: "cmp_1", lineItemId: "li_2", currency: "USD" },
      });
    });
  });

  it("throws when the invoice was finalized but the DB record persist fails", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce(buildCampaign() as never)
      .mockResolvedValueOnce(buildDraftInvoiceCampaign() as never);
    happyPath();
    vi.mocked(updateInvoiceStripeFields).mockRejectedValue(
      new Error("DB down"),
    );

    await expect(activateCampaign("cmp_1", opts)).rejects.toThrow("DB down");
    expect(db.campaign.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "active" }),
      }),
    );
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

  it("rejects zero line items even with a positive platform fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 5_000 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Add at least one creator line item to activate",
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

  it("rejects an entirely empty campaign for its missing line item first", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Add at least one creator line item to activate",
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
