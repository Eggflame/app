import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asCents } from "@/lib/money";

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  issueForPayout: vi.fn(),
}));

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  getLatestInvoiceForCampaign: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  getReleasedTransferTotalCents: vi.fn(),
  getPayoutForRelease: vi.fn(),
  recordPayoutTransferAttempt: vi.fn(),
  recordPayoutTransferRefusal: vi.fn(),
  setPayoutSelfBillingStatus: vi.fn(),
  updatePayoutTransfer: vi.fn(),
}));

vi.mock("@/features/payouts/settlement", () => ({
  readCreatorSettlement: vi.fn(),
  resolveBrandSideSettlement: vi.fn(),
}));

vi.mock("@/features/payouts/stripe", () => ({
  createStripeTransfer: vi.fn(),
  extractStripeTransferFields: vi.fn(() => ({
    stripeTransferAmount: 0,
    stripeTransferCurrency: "eur",
    stripeTransferCreatedAt: new Date(0),
  })),
  tagTransferWithSelfBilledInvoice: vi.fn(),
  getStripeAvailableBalance: vi.fn(),
  findTransferForPayout: vi.fn(),
}));

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("@/lib/logger");
vi.mock("@/lib/prisma");

import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  getPayoutForRelease,
  getReleasedTransferTotalCents,
  recordPayoutTransferAttempt,
  recordPayoutTransferRefusal,
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { releasePayout } from "@/features/payouts/release-payout";
import {
  readCreatorSettlement,
  resolveBrandSideSettlement,
} from "@/features/payouts/settlement";
import {
  createStripeTransfer,
  findTransferForPayout,
  getStripeAvailableBalance,
} from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { issueForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function buildPayout(overrides: Record<string, unknown> = {}) {
  return {
    id: "po_1",
    campaignId: "cmp_1",
    currency: "EUR",
    stripeTransferId: null,
    stripeTransferAmount: null,
    transferAttemptedAt: null,
    creatorCurrency: null,
    creatorCurrencyAmount: null,
    selfBilledInvoice: null,
    campaign: {
      id: "cmp_1",
      referenceId: "REF-1",
      name: "Spring Drop",
      status: "completed",
      archivedAt: null,
      currency: "EUR",
      invoices: [{ stripeInvoiceStatus: "paid", fundsAvailableAt: null }],
    },
    lineItem: {
      id: "li_1",
      amount: 50_000,
      description: "Reel post",
      deliverable: { status: "approved" },
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        stripeBuyerCustomerId: "cus_1",
        taxIdTypes: ["nl_vat"],
        taxCountry: "NL",
        selfBillingAgreedAt: new Date("2026-01-01"),
        organization: { name: "Cool Creator" },
      },
    },
    ...overrides,
  };
}

function happyPathSetup() {
  resolve(getCreatorStripeAccount, {
    currentlyDue: [],
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    isVerified: true,
  });
  resolve(resolveBrandSideSettlement, {
    kind: "resolved",
    amountCents: 50_000,
    currency: "EUR",
    sourceTransactionId: null,
  });
  vi.mocked(createStripeTransfer).mockResolvedValue({
    id: "tr_1",
    amount: 50_000,
    currency: "eur",
    created: 0,
  } as unknown as Stripe.Transfer as never);
  resolve(readCreatorSettlement, {
    creatorAmountCents: asCents(49_500),
    creatorCurrency: "eur",
  });
  resolve(getPlatform, {
    legalName: "Eggflame",
    contactEmail: "ops@example.com",
    taxId: "NL000",
    taxIdType: "vat",
    address: null,
  });
  resolve(issueForPayout, {
    stripeInvoiceId: "in_creator_1",
    transferId: "tr_test_1",
  });
}

describe("releasePayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(updatePayoutTransfer, true);
    resolve(db.deliverable.updateMany, { count: 1 });
  });

  it.each([
    ["DE", ["eu_vat"], 50_000],
    ["NL", ["nl_vat"], 60_500],
  ])(
    "a payout released after a refused country change uses the original VAT treatment (stored %s)",
    async (taxCountry, taxIdTypes, brandAmountCents) => {
      happyPathSetup();
      const payout = buildPayout();
      resolve(getPayoutForRelease, {
        ...payout,
        lineItem: {
          ...payout.lineItem,
          creator: { ...payout.lineItem.creator, taxCountry, taxIdTypes },
        },
      });

      await releasePayout({ payoutId: "po_1" });

      expect(resolveBrandSideSettlement).toHaveBeenCalledWith(
        expect.objectContaining({ lineItemBrandAmountCents: brandAmountCents }),
      );
    },
  );

  it("a transfer above the limit is refused before Stripe is called", async () => {
    happyPathSetup();
    resolve(getPayoutForRelease, buildPayout());
    resolve(resolveBrandSideSettlement, {
      kind: "resolved",
      amountCents: 100_000_000,
      currency: "EUR",
      sourceTransactionId: null,
    });

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result).toEqual({
      kind: "ineligible",
      payoutId: "po_1",
      reason: "Payout amount can be at most 999,999.99",
    });
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    expect(recordPayoutTransferAttempt).not.toHaveBeenCalled();
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("a transfer at the limit is created", async () => {
    happyPathSetup();
    resolve(getPayoutForRelease, buildPayout());
    resolve(resolveBrandSideSettlement, {
      kind: "resolved",
      amountCents: 99_999_999,
      currency: "EUR",
      sourceTransactionId: null,
    });

    await releasePayout({ payoutId: "po_1" });

    expect(createStripeTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 99_999_999 }),
    );
  });

  it("returns ineligible when the payout is not found", async () => {
    resolve(getPayoutForRelease, null);
    const result = await releasePayout({ payoutId: "po_missing" });
    expect(result).toEqual({
      kind: "ineligible",
      payoutId: "po_missing",
      reason: "Payout not found",
    });
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("returns already_released when transfer and invoice both exist", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        stripeTransferId: "tr_existing",
        selfBilledInvoice: { id: "ci_1" },
      }),
    );
    const result = await releasePayout({ payoutId: "po_1" });
    expect(result).toEqual({
      kind: "already_released",
      payoutId: "po_1",
      transferId: "tr_existing",
    });
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it.each([
    ["open", [{ stripeInvoiceStatus: "open", fundsAvailableAt: null }]],
    ["missing", []],
  ])(
    "refuses to release while the brand invoice is %s",
    async (_label, invoices) => {
      happyPathSetup();
      resolve(
        getPayoutForRelease,
        buildPayout({ campaign: { ...buildPayout().campaign, invoices } }),
      );

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toEqual({
        kind: "deferred",
        payoutId: "po_1",
        reason:
          "The brand invoice must be paid before this payout can be released",
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
      expect(issueForPayout).not.toHaveBeenCalled();
    },
  );

  describe("with a refunded or credited brand invoice", () => {
    const REASON =
      "The brand invoice was refunded or credited. Review the campaign before releasing payouts.";

    function adjustedPayout(adjustment: Record<string, number>) {
      return buildPayout({
        campaign: {
          ...buildPayout().campaign,
          invoices: [
            {
              stripeInvoiceStatus: "paid",
              fundsAvailableAt: null,
              amountRefunded: null,
              amountCredited: null,
              ...adjustment,
            },
          ],
        },
      });
    }

    it.each([
      ["refunded", { amountRefunded: 1_000 }],
      ["credited", { amountCredited: 1_000 }],
    ])(
      "refuses to release when the invoice is %s",
      async (_label, adjustment) => {
        happyPathSetup();
        resolve(getPayoutForRelease, adjustedPayout(adjustment));

        const result = await releasePayout({ payoutId: "po_1" });

        expect(result).toEqual({
          kind: "ineligible",
          payoutId: "po_1",
          reason: REASON,
        });
        expect(createStripeTransfer).not.toHaveBeenCalled();
        expect(issueForPayout).not.toHaveBeenCalled();
      },
    );

    it("refuses even when the admin overrides the unpaid-invoice check", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, adjustedPayout({ amountRefunded: 1_000 }));

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result).toEqual({
        kind: "ineligible",
        payoutId: "po_1",
        reason: REASON,
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });

    it("refuses the unpaid-invoice override on an open invoice that was credited", async () => {
      happyPathSetup();
      resolve(getLatestInvoiceForCampaign, {
        stripeInvoiceStatus: "open",
        amountRefunded: null,
        amountCredited: 5_000,
      });
      resolve(
        getPayoutForRelease,
        buildPayout({
          campaign: {
            ...buildPayout().campaign,
            status: "active",
            invoices: [],
          },
        }),
      );

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result).toEqual({
        kind: "ineligible",
        payoutId: "po_1",
        reason: REASON,
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });

    it("still returns already_released for a payout that went out before the refund", async () => {
      resolve(getPayoutForRelease, {
        ...adjustedPayout({ amountRefunded: 1_000 }),
        stripeTransferId: "tr_existing",
        selfBilledInvoice: { id: "ci_1" },
      });

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toEqual({
        kind: "already_released",
        payoutId: "po_1",
        transferId: "tr_existing",
      });
    });
  });

  describe("with the unpaid-invoice override", () => {
    function setLatestInvoice(stripeInvoiceStatus: string | null) {
      resolve(
        getLatestInvoiceForCampaign,
        stripeInvoiceStatus ? { stripeInvoiceStatus } : null,
      );
    }

    function unpaidPayout(overrides: Record<string, unknown> = {}) {
      return buildPayout({
        campaign: { ...buildPayout().campaign, status: "active", invoices: [] },
        ...overrides,
      });
    }

    beforeEach(() => {
      setLatestInvoice("open");
    });

    it("releases on an open invoice with one Transfer at the normal amount and idempotency key, and issues the self-billed invoice", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, unpaidPayout());

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result).toEqual({
        kind: "released",
        payoutId: "po_1",
        transferId: "tr_1",
        amountCents: 50_000,
      });
      expect(createStripeTransfer).toHaveBeenCalledTimes(1);
      expect(createStripeTransfer).toHaveBeenCalledWith({
        amountCents: 50_000,
        currency: "EUR",
        stripeAccountId: "acct_1",
        campaignId: "cmp_1",
        payoutId: "po_1",
        sourceTransactionId: null,
        idempotencyKey: "payout-po_1",
      });
      expect(issueForPayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    });

    it("defers with the shortfall message when the balance is short, and leaves the payout releasable", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, unpaidPayout());
      vi.mocked(createStripeTransfer).mockRejectedValue({
        type: "StripeInvalidRequestError",
        code: "balance_insufficient",
        message: "Insufficient funds in your platform account",
        statusCode: 400,
      });
      vi.mocked(getStripeAvailableBalance).mockResolvedValue(asCents(20_000));

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result.kind).toBe("deferred");
      if (result.kind === "deferred") {
        expect(result.reason).toMatch(/stripe balance is/i);
        expect(result.reason).toContain("Top up in Stripe");
      }
      expect(createStripeTransfer).toHaveBeenCalledTimes(1);
      expect(updatePayoutTransfer).not.toHaveBeenCalled();
      expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
      expect(issueForPayout).not.toHaveBeenCalled();
    });

    it.each(["draft", "void", "uncollectible", null])(
      "still refuses while the latest brand invoice is %s",
      async (status) => {
        happyPathSetup();
        setLatestInvoice(status);
        resolve(getPayoutForRelease, unpaidPayout());

        const result = await releasePayout({
          payoutId: "po_1",
          allowUnpaidInvoice: true,
        });

        expect(result).toEqual({
          kind: "deferred",
          payoutId: "po_1",
          reason:
            "The brand invoice must be paid before this payout can be released",
        });
        expect(getLatestInvoiceForCampaign).toHaveBeenCalledWith("cmp_1");
        expect(createStripeTransfer).not.toHaveBeenCalled();
        expect(issueForPayout).not.toHaveBeenCalled();
      },
    );

    it("does not read the latest invoice without the override", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, unpaidPayout());

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toEqual({
        kind: "deferred",
        payoutId: "po_1",
        reason:
          "The brand invoice must be paid before this payout can be released",
      });
      expect(getLatestInvoiceForCampaign).not.toHaveBeenCalled();
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });

    it.each([
      [
        "archived",
        { status: "active", archivedAt: new Date("2026-01-01") },
        "This campaign is archived. Unarchive it to release payouts.",
      ],
      [
        "cancelled",
        { status: "cancelled", archivedAt: null },
        "This campaign is cancelled. Payouts can't be released.",
      ],
    ])(
      "still refuses a payout of a %s campaign",
      async (_label, lock, reason) => {
        happyPathSetup();
        resolve(
          getPayoutForRelease,
          buildPayout({
            campaign: { ...buildPayout().campaign, invoices: [], ...lock },
          }),
        );

        const result = await releasePayout({
          payoutId: "po_1",
          allowUnpaidInvoice: true,
        });

        expect(result).toEqual({
          kind: "ineligible",
          payoutId: "po_1",
          reason,
        });
        expect(createStripeTransfer).not.toHaveBeenCalled();
      },
    );

    it("still defers while the deliverable is not approved", async () => {
      happyPathSetup();
      resolve(
        getPayoutForRelease,
        unpaidPayout({
          lineItem: {
            ...buildPayout().lineItem,
            deliverable: { status: "pending" },
          },
        }),
      );

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result).toEqual({
        kind: "deferred",
        payoutId: "po_1",
        reason:
          "Deliverable must be approved before this payout can be released",
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });

    it("still refuses a creator who is not verified on Stripe", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, unpaidPayout());
      resolve(getCreatorStripeAccount, {
        currentlyDue: ["external_account"],
        isMerchantActive: false,
        isRecipientActive: false,
        isDetailsSubmitted: true,
        isVerified: false,
      });

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result.kind).toBe("ineligible");
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });

    it("passes on the deferred reason when the received amount is unknown", async () => {
      happyPathSetup();
      resolve(getPayoutForRelease, unpaidPayout({ currency: "GBP" }));
      resolve(resolveBrandSideSettlement, {
        kind: "deferred",
        reason: "The payout amount is unknown until the brand pays",
      });

      const result = await releasePayout({
        payoutId: "po_1",
        allowUnpaidInvoice: true,
      });

      expect(result).toEqual({
        kind: "deferred",
        payoutId: "po_1",
        reason: "The payout amount is unknown until the brand pays",
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });
  });

  it.each([
    [
      "archived",
      { status: "completed", archivedAt: new Date("2026-01-01") },
      "This campaign is archived. Unarchive it to release payouts.",
    ],
    [
      "cancelled",
      { status: "cancelled", archivedAt: null },
      "This campaign is cancelled. Payouts can't be released.",
    ],
  ])(
    "refuses to release a payout of a %s campaign",
    async (_label, lock, reason) => {
      happyPathSetup();
      resolve(
        getPayoutForRelease,
        buildPayout({ campaign: { ...buildPayout().campaign, ...lock } }),
      );

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toEqual({ kind: "ineligible", payoutId: "po_1", reason });
      expect(createStripeTransfer).not.toHaveBeenCalled();
      expect(issueForPayout).not.toHaveBeenCalled();
    },
  );

  it("releases a payout for a paid invoice on an active campaign", async () => {
    happyPathSetup();
    resolve(getPayoutForRelease, buildPayout());

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result).toEqual({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 50_000,
    });
    expect(createStripeTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "payout-po_1" }),
    );
  });

  it("defers when the deliverable is not yet approved", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        lineItem: {
          ...buildPayout().lineItem,
          deliverable: { status: "pending" },
        },
      }),
    );
    const result = await releasePayout({ payoutId: "po_1" });
    expect(result.kind).toBe("deferred");
    if (result.kind === "deferred") {
      expect(result.reason).toMatch(/deliverable/i);
    }
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("releases even while the brand-invoice funds are still pending on the platform balance", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        campaign: {
          ...buildPayout().campaign,
          invoices: [
            {
              stripeInvoiceStatus: "paid",
              fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
            },
          ],
        },
      }),
    );
    happyPathSetup();

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result.kind).toBe("released");
    expect(createStripeTransfer).toHaveBeenCalledTimes(1);
  });

  it("creates the Transfer for the settled amount with the payout idempotency key", async () => {
    resolve(getPayoutForRelease, buildPayout());
    happyPathSetup();

    await releasePayout({ payoutId: "po_1" });

    expect(createStripeTransfer).toHaveBeenCalledWith({
      amountCents: 50_000,
      currency: "EUR",
      stripeAccountId: expect.any(String),
      campaignId: "cmp_1",
      payoutId: "po_1",
      sourceTransactionId: null,
      idempotencyKey: "payout-po_1",
    });
  });

  it("marks ineligible when the creator is not Stripe-verified", async () => {
    resolve(getPayoutForRelease, buildPayout());
    resolve(getCreatorStripeAccount, {
      currentlyDue: ["external_account"],
      isMerchantActive: false,
      isRecipientActive: false,
      isDetailsSubmitted: true,
      isVerified: false,
    });
    const result = await releasePayout({ payoutId: "po_1" });
    expect(result.kind).toBe("ineligible");
    if (result.kind === "ineligible") {
      expect(result.reason).toContain("external_account");
    }
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("defers when brand-side settlement is not yet available", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        currency: "USD",
        campaign: { ...buildPayout().campaign, currency: "USD" },
      }),
    );
    happyPathSetup();
    resolve(resolveBrandSideSettlement, {
      kind: "deferred",
      reason:
        "Brand-invoice charge has not settled yet. Retry once the BalanceTransaction is available",
    });

    const result = await releasePayout({ payoutId: "po_1" });
    expect(result.kind).toBe("deferred");
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("skips Transfer creation on mid-retry when transferId exists but invoice was never issued", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        stripeTransferId: "tr_prev",
        creatorCurrency: "eur",
        creatorCurrencyAmount: 49_500,
        selfBilledInvoice: null,
      }),
    );
    happyPathSetup();

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result).toMatchObject({ kind: "released", transferId: "tr_prev" });
    expect(createStripeTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).toHaveBeenCalledOnce();
  });

  it("returns transfer_failed when Stripe Transfer creation throws a StripeError without an HTTP status", async () => {
    resolve(getPayoutForRelease, buildPayout());
    happyPathSetup();
    vi.mocked(createStripeTransfer).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "account_invalid",
      message: "The destination account is invalid",
      requestId: "req_xyz",
    });

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result.kind).toBe("transfer_failed");
    if (result.kind === "transfer_failed") {
      expect(result.reason).toContain("req_xyz");
    }
    expect(updatePayoutTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("returns deferred with the shortfall reason when Stripe rejects the transfer as balance_insufficient", async () => {
    resolve(getPayoutForRelease, buildPayout());
    happyPathSetup();
    vi.mocked(createStripeTransfer).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "balance_insufficient",
      message: "Insufficient funds in your platform account",
      requestId: "req_xyz",
      statusCode: 400,
    });
    vi.mocked(getStripeAvailableBalance).mockResolvedValue(asCents(20_000));

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result.kind).toBe("deferred");
    if (result.kind === "deferred") {
      expect(result.reason).toMatch(/stripe balance is/i);
      expect(result.reason).toContain("Top up in Stripe");
    }
    expect(updatePayoutTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  describe("Transfer idempotency key", () => {
    const balanceInsufficient = {
      type: "StripeInvalidRequestError",
      code: "balance_insufficient",
      message: "Insufficient funds in your platform account",
      statusCode: 400,
    };

    function transferKeys() {
      return vi
        .mocked(createStripeTransfer)
        .mock.calls.map(([params]) => params.idempotencyKey);
    }

    beforeEach(() => {
      happyPathSetup();
      vi.mocked(getStripeAvailableBalance).mockResolvedValue(asCents(20_000));
    });

    it("uses the bare payout key for the first attempt and records nothing on success", async () => {
      resolve(getPayoutForRelease, buildPayout());

      await releasePayout({ payoutId: "po_1" });

      expect(transferKeys()).toEqual(["payout-po_1"]);
      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
    });

    it("treats a stored null refusal count as the first attempt", async () => {
      resolve(getPayoutForRelease, buildPayout({ transferRefusals: null }));

      await releasePayout({ payoutId: "po_1" });

      expect(transferKeys()).toEqual(["payout-po_1"]);
    });

    it("records the refusal against the count it read when the balance is short", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(createStripeTransfer).mockRejectedValue(balanceInsufficient);

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("deferred");
      expect(transferKeys()).toEqual(["payout-po_1"]);
      expect(recordPayoutTransferRefusal).toHaveBeenCalledExactlyOnceWith(
        "po_1",
        0,
      );
    });

    it("uses a new key after one refusal", async () => {
      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 1 }));

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("released");
      expect(transferKeys()).toEqual(["payout-po_1-retry-1"]);
      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
    });

    it("steps the key again when the retry is refused too", async () => {
      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 1 }));
      vi.mocked(createStripeTransfer).mockRejectedValue(balanceInsufficient);

      await releasePayout({ payoutId: "po_1" });

      expect(transferKeys()).toEqual(["payout-po_1-retry-1"]);
      expect(recordPayoutTransferRefusal).toHaveBeenCalledExactlyOnceWith(
        "po_1",
        1,
      );

      vi.mocked(createStripeTransfer).mockClear();
      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 2 }));
      await releasePayout({ payoutId: "po_1" });

      expect(transferKeys()).toEqual(["payout-po_1-retry-2"]);
    });

    it("sends a normal release with source_transaction on the new key after a refused early release", async () => {
      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 1 }));
      resolve(resolveBrandSideSettlement, {
        kind: "resolved",
        amountCents: 50_000,
        currency: "EUR",
        sourceTransactionId: "ch_1",
      });

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("released");
      expect(createStripeTransfer).toHaveBeenCalledExactlyOnceWith({
        amountCents: 50_000,
        currency: "EUR",
        stripeAccountId: "acct_1",
        campaignId: "cmp_1",
        payoutId: "po_1",
        sourceTransactionId: "ch_1",
        idempotencyKey: "payout-po_1-retry-1",
      });
    });

    it.each([
      [
        "a Stripe 5xx",
        { type: "StripeAPIError", message: "Stripe is down", statusCode: 500 },
      ],
      [
        "a Stripe connection error",
        { type: "StripeConnectionError", message: "socket hang up" },
      ],
      [
        "a key still in use by an overlapping request",
        {
          type: "StripeIdempotencyError",
          code: "idempotency_key_in_use",
          message: "Another request is using this key",
          statusCode: 409,
        },
      ],
      [
        "an idempotency_error for changed parameters",
        {
          type: "StripeIdempotencyError",
          message:
            "Keys for idempotent requests can only be used with the same parameters",
          statusCode: 400,
        },
      ],
      [
        "a rate limit",
        {
          type: "StripeRateLimitError",
          message: "Too many requests",
          statusCode: 429,
        },
      ],
      [
        "a conflict",
        {
          type: "StripeInvalidRequestError",
          message: "Lock timeout",
          statusCode: 409,
        },
      ],
      [
        "a refusal without an HTTP status",
        {
          type: "StripeInvalidRequestError",
          code: "account_invalid",
          message: "The destination account is invalid",
        },
      ],
    ])("keeps the same key for the retry after %s", async (_label, error) => {
      for (const transferRefusals of [undefined, 1]) {
        vi.mocked(createStripeTransfer).mockClear();
        resolve(getPayoutForRelease, buildPayout({ transferRefusals }));
        vi.mocked(createStripeTransfer).mockRejectedValueOnce(error);

        const failed = await releasePayout({ payoutId: "po_1" });
        const retried = await releasePayout({ payoutId: "po_1" });

        const key = transferRefusals ? "payout-po_1-retry-1" : "payout-po_1";
        expect(failed.kind).toBe("transfer_failed");
        expect(retried.kind).toBe("released");
        expect(transferKeys()).toEqual([key, key]);
      }
      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
    });

    it.each([
      ["a 400 invalid request", "StripeInvalidRequestError", 400],
      ["a 402 card error", "StripeCardError", 402],
      ["a 403 permission error", "StripePermissionError", 403],
      ["a 404 invalid request", "StripeInvalidRequestError", 404],
    ])("advances the key after %s", async (_label, type, statusCode) => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(createStripeTransfer).mockRejectedValueOnce({
        type,
        code: "account_invalid",
        message: "The destination account is invalid",
        statusCode,
      });

      const refused = await releasePayout({ payoutId: "po_1" });

      expect(refused).toEqual({
        kind: "transfer_failed",
        payoutId: "po_1",
        reason:
          "Stripe Transfer creation failed: The destination account is invalid",
      });
      expect(recordPayoutTransferRefusal).toHaveBeenCalledExactlyOnceWith(
        "po_1",
        0,
      );

      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 1 }));
      const retried = await releasePayout({ payoutId: "po_1" });

      expect(retried.kind).toBe("released");
      expect(transferKeys()).toEqual(["payout-po_1", "payout-po_1-retry-1"]);
    });

    it("keeps the key on an idempotency_error even with a 400 status", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(createStripeTransfer).mockRejectedValueOnce({
        type: "StripeIdempotencyError",
        code: "idempotency_error",
        message:
          "Keys for idempotent requests can only be used with the same parameters",
        statusCode: 400,
      });

      await releasePayout({ payoutId: "po_1" });
      await releasePayout({ payoutId: "po_1" });

      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
      expect(transferKeys()).toEqual(["payout-po_1", "payout-po_1"]);
    });

    it("keeps the key on idempotency_key_in_use", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(createStripeTransfer).mockRejectedValueOnce({
        type: "StripeInvalidRequestError",
        code: "idempotency_key_in_use",
        message: "Another request is using this key",
        statusCode: 400,
      });

      await releasePayout({ payoutId: "po_1" });

      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
    });

    it("keeps the same key for the retry after a thrown network error", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(createStripeTransfer).mockRejectedValueOnce(
        new Error("ETIMEDOUT"),
      );

      await expect(releasePayout({ payoutId: "po_1" })).rejects.toThrow(
        "ETIMEDOUT",
      );
      await releasePayout({ payoutId: "po_1" });

      expect(transferKeys()).toEqual(["payout-po_1", "payout-po_1"]);
      expect(recordPayoutTransferRefusal).not.toHaveBeenCalled();
    });
  });

  describe("a previous attempt may have created a Transfer", () => {
    const earlier = new Date("2026-11-01T10:00:00.000Z");
    const found = {
      id: "tr_found",
      amount: 50_000,
      currency: "eur",
      created: 1_700_000_000,
      metadata: { payout_id: "po_1" },
    };

    beforeEach(() => {
      happyPathSetup();
    });

    it("links the Transfer Stripe already holds and creates no new one", async () => {
      resolve(
        getPayoutForRelease,
        buildPayout({ transferAttemptedAt: earlier }),
      );
      resolve(findTransferForPayout, found);

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toEqual({
        kind: "released",
        payoutId: "po_1",
        transferId: "tr_found",
        amountCents: 50_000,
      });
      expect(findTransferForPayout).toHaveBeenCalledExactlyOnceWith({
        destination: "acct_1",
        payoutId: "po_1",
        attemptedAt: earlier,
      });
      expect(createStripeTransfer).not.toHaveBeenCalled();
      expect(recordPayoutTransferAttempt).not.toHaveBeenCalled();
      expect(readCreatorSettlement).toHaveBeenCalledExactlyOnceWith({
        transfer: found,
        stripeAccountId: "acct_1",
      });
      expect(updatePayoutTransfer).toHaveBeenCalledExactlyOnceWith(
        "po_1",
        "tr_found",
        expect.any(Object),
        { creatorCurrency: "eur", creatorCurrencyAmount: 49_500 },
      );
      expect(issueForPayout).toHaveBeenCalledExactlyOnceWith({
        payoutId: "po_1",
      });
    });

    it("creates the Transfer when Stripe holds none", async () => {
      resolve(
        getPayoutForRelease,
        buildPayout({ transferAttemptedAt: earlier }),
      );
      resolve(findTransferForPayout, null);

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("released");
      expect(createStripeTransfer).toHaveBeenCalledOnce();
      expect(
        vi.mocked(findTransferForPayout).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi.mocked(recordPayoutTransferAttempt).mock.invocationCallOrder[0],
      );
    });

    it("does not look on Stripe for a payout never attempted", async () => {
      resolve(getPayoutForRelease, buildPayout());

      await releasePayout({ payoutId: "po_1" });

      expect(findTransferForPayout).not.toHaveBeenCalled();
    });

    it("records the attempt before it creates the Transfer", async () => {
      resolve(getPayoutForRelease, buildPayout());

      await releasePayout({ payoutId: "po_1" });

      expect(recordPayoutTransferAttempt).toHaveBeenCalledExactlyOnceWith(
        "po_1",
      );
      expect(
        vi.mocked(recordPayoutTransferAttempt).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi.mocked(createStripeTransfer).mock.invocationCallOrder[0],
      );
    });

    it("creates no Transfer when the lookup itself fails", async () => {
      resolve(
        getPayoutForRelease,
        buildPayout({ transferAttemptedAt: earlier }),
      );
      vi.mocked(findTransferForPayout).mockRejectedValueOnce({
        type: "StripeAPIError",
        message: "Stripe is down",
        statusCode: 500,
      });

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("transfer_failed");
      expect(createStripeTransfer).not.toHaveBeenCalled();
    });
  });

  describe("claim against Undo", () => {
    const claim = {
      where: { lineItemId: "li_1", status: "approved" },
      data: { releaseClaimedAt: expect.any(Date) },
    };

    it("release claims the payout before Stripe is called", async () => {
      resolve(getPayoutForRelease, buildPayout());
      happyPathSetup();

      await releasePayout({ payoutId: "po_1" });

      expect(db.deliverable.updateMany).toHaveBeenCalledExactlyOnceWith(claim);
      expect(
        vi.mocked(db.deliverable.updateMany).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi.mocked(createStripeTransfer).mock.invocationCallOrder[0],
      );
    });

    it("release does not call Stripe when Undo won the race", async () => {
      resolve(getPayoutForRelease, buildPayout());
      happyPathSetup();
      resolve(db.deliverable.updateMany, { count: 0 });

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result).toMatchObject({ kind: "deferred", payoutId: "po_1" });
      expect(createStripeTransfer).not.toHaveBeenCalled();
      expect(recordPayoutTransferAttempt).not.toHaveBeenCalled();
    });

    it("a retry after a claim with no recorded transfer sends the transfer with the same idempotency key", async () => {
      resolve(getPayoutForRelease, buildPayout());
      happyPathSetup();
      vi.mocked(createStripeTransfer).mockRejectedValueOnce(
        new Error("process died"),
      );
      await expect(releasePayout({ payoutId: "po_1" })).rejects.toThrow();
      resolve(
        getPayoutForRelease,
        buildPayout({ transferAttemptedAt: new Date() }),
      );
      resolve(findTransferForPayout, null);

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("released");
      expect(vi.mocked(db.deliverable.updateMany).mock.calls).toEqual([
        [claim],
        [claim],
      ]);
      expect(
        vi
          .mocked(createStripeTransfer)
          .mock.calls.map(([params]) => params.idempotencyKey),
      ).toEqual(["payout-po_1", "payout-po_1"]);
    });
  });

  describe("card charge source amount", () => {
    const sourceAmountRefusal = {
      type: "StripeInvalidRequestError",
      message:
        "Transfers using this transaction as a source must not exceed the source amount of the transaction.",
      statusCode: 400,
    };

    function cardSettlement() {
      resolve(resolveBrandSideSettlement, {
        kind: "resolved",
        amountCents: 50_000,
        currency: "EUR",
        sourceTransactionId: "ch_1",
        sourceAmountCents: 100_000,
      });
    }

    beforeEach(() => {
      happyPathSetup();
      cardSettlement();
    });

    it("keeps source_transaction and the bare key when the payout fits in the charge", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(getReleasedTransferTotalCents).mockResolvedValue(
        asCents(50_000),
      );

      await releasePayout({ payoutId: "po_1" });

      expect(getReleasedTransferTotalCents).toHaveBeenCalledExactlyOnceWith({
        campaignId: "cmp_1",
        currency: "EUR",
        excludePayoutId: "po_1",
      });
      expect(createStripeTransfer).toHaveBeenCalledExactlyOnceWith({
        amountCents: 50_000,
        currency: "EUR",
        stripeAccountId: "acct_1",
        campaignId: "cmp_1",
        payoutId: "po_1",
        sourceTransactionId: "ch_1",
        idempotencyKey: "payout-po_1",
      });
    });

    it("sends the last payout without source_transaction when it would exceed the charge", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(getReleasedTransferTotalCents).mockResolvedValue(
        asCents(50_001),
      );

      const result = await releasePayout({ payoutId: "po_1" });

      expect(result.kind).toBe("released");
      expect(createStripeTransfer).toHaveBeenCalledExactlyOnceWith({
        amountCents: 50_000,
        currency: "EUR",
        stripeAccountId: "acct_1",
        campaignId: "cmp_1",
        payoutId: "po_1",
        sourceTransactionId: null,
        idempotencyKey: "payout-po_1",
      });
    });

    it("advances the key on a source-amount refusal and retries without source_transaction", async () => {
      resolve(getPayoutForRelease, buildPayout());
      vi.mocked(getReleasedTransferTotalCents).mockResolvedValue(
        asCents(50_000),
      );
      vi.mocked(createStripeTransfer).mockRejectedValueOnce(
        sourceAmountRefusal,
      );

      const refused = await releasePayout({ payoutId: "po_1" });

      expect(refused.kind).toBe("transfer_failed");
      expect(recordPayoutTransferRefusal).toHaveBeenCalledExactlyOnceWith(
        "po_1",
        0,
      );

      resolve(getPayoutForRelease, buildPayout({ transferRefusals: 1 }));
      vi.mocked(getReleasedTransferTotalCents).mockResolvedValue(
        asCents(60_000),
      );
      vi.mocked(createStripeTransfer).mockClear();

      const retried = await releasePayout({ payoutId: "po_1" });

      expect(retried.kind).toBe("released");
      expect(createStripeTransfer).toHaveBeenCalledExactlyOnceWith({
        amountCents: 50_000,
        currency: "EUR",
        stripeAccountId: "acct_1",
        campaignId: "cmp_1",
        payoutId: "po_1",
        sourceTransactionId: null,
        idempotencyKey: "payout-po_1-retry-1",
      });
    });
  });

  it("re-throws non-Stripe errors from Transfer creation", async () => {
    resolve(getPayoutForRelease, buildPayout());
    happyPathSetup();
    vi.mocked(createStripeTransfer).mockRejectedValue(new Error("ECONNRESET"));

    await expect(releasePayout({ payoutId: "po_1" })).rejects.toThrow(
      "ECONNRESET",
    );
    expect(updatePayoutTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("returns issuance_failed and emits an admin event when self-billed invoice issuance throws", async () => {
    resolve(getPayoutForRelease, buildPayout());
    happyPathSetup();
    vi.mocked(issueForPayout).mockRejectedValue(new Error("Stripe API down"));

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result.kind).toBe("issuance_failed");
    if (result.kind === "issuance_failed") {
      expect(result.transferId).toBe("tr_1");
    }
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "failed");
    expect(emitAdminEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "self_billing_failed",
        entity: "payout",
        entityId: "po_1",
      }),
    );
  });
});
