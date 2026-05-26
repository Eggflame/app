import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    payout: { findUnique: vi.fn(), findMany: vi.fn() },
    invoice: { findFirst: vi.fn() },
    campaignLineItem: { aggregate: vi.fn() },
  },
}));

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  issueForPayout: vi.fn(),
}));

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  setPayoutSelfBillingStatus: vi.fn(),
  updatePayoutTransfer: vi.fn(),
}));

vi.mock("@/features/payouts/email", () => ({
  sendPayoutReleasedEmail: vi.fn(),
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
}));

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { releasePayout } from "@/features/payouts/release-payout";
import {
  readCreatorSettlement,
  resolveBrandSideSettlement,
} from "@/features/payouts/settlement";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { issueForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { db } from "@/lib/prisma";

function buildPayout(overrides: Record<string, unknown> = {}) {
  return {
    id: "po_1",
    campaignId: "cmp_1",
    currency: "EUR",
    stripeTransferId: null,
    stripeTransferAmount: null,
    creatorCurrency: null,
    creatorCurrencyAmount: null,
    selfBilledInvoice: null,
    campaign: {
      id: "cmp_1",
      referenceId: "REF-1",
      name: "Spring Drop",
      status: "completed",
      currency: "EUR",
    },
    lineItem: {
      id: "li_1",
      amount: 50_000,
      description: "Reel post",
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        stripeBuyerCustomerId: "cus_1",
        taxId: "TAX1",
        taxCountry: "NL",
        selfBillingAgreedAt: new Date("2026-01-01"),
        organization: { name: "Cool Creator" },
      },
    },
    ...overrides,
  };
}

function happyPathSetup() {
  vi.mocked(getCreatorStripeAccount).mockResolvedValue({
    currentlyDue: [],
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    isVerified: true,
  });
  vi.mocked(resolveBrandSideSettlement).mockResolvedValue({
    kind: "resolved",
    eurAmountCents: 50_000,
    brandToEurFxRate: 1,
    sourceTransactionId: null,
  });
  vi.mocked(createStripeTransfer).mockResolvedValue({
    id: "tr_1",
    amount: 50_000,
    currency: "eur",
    created: 0,
  } as unknown as Stripe.Transfer);
  vi.mocked(readCreatorSettlement).mockResolvedValue({
    creatorAmountCents: 49_500,
    creatorCurrency: "eur",
  } as never);
  vi.mocked(getPlatform).mockResolvedValue({
    legalName: "Eggflame",
    contactEmail: "ops@example.com",
    taxId: "NL000",
    taxIdType: "vat",
    address: null,
  } as never);
  vi.mocked(issueForPayout).mockResolvedValue({
    stripeInvoiceId: "in_creator_1",
    transferId: "tr_test_1",
  });
}

describe("releasePayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns ineligible when the payout is not found", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(null);
    const result = await releasePayout({ payoutId: "po_missing" });
    expect(result).toEqual({
      kind: "ineligible",
      payoutId: "po_missing",
      reason: "Payout not found",
    });
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("returns already_released when transfer and invoice both exist", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(
      buildPayout({
        stripeTransferId: "tr_existing",
        selfBilledInvoice: { id: "ci_1" },
      }) as never,
    );
    const result = await releasePayout({ payoutId: "po_1" });
    expect(result).toEqual({
      kind: "already_released",
      payoutId: "po_1",
      transferId: "tr_existing",
    });
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("defers when the campaign is not yet completed", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(
      buildPayout({
        campaign: { ...buildPayout().campaign, status: "active" },
      }) as never,
    );
    const result = await releasePayout({ payoutId: "po_1" });
    expect(result.kind).toBe("deferred");
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("marks ineligible when the creator is not Stripe-verified", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(buildPayout() as never);
    vi.mocked(getCreatorStripeAccount).mockResolvedValue({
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
    vi.mocked(db.payout.findUnique).mockResolvedValue(
      buildPayout({
        currency: "USD",
        campaign: { ...buildPayout().campaign, currency: "USD" },
      }) as never,
    );
    happyPathSetup();
    vi.mocked(resolveBrandSideSettlement).mockResolvedValue({
      kind: "deferred",
      reason:
        "Brand-invoice charge has not settled yet. Retry once the BalanceTransaction is available",
    });

    const result = await releasePayout({ payoutId: "po_1" });
    expect(result.kind).toBe("deferred");
    expect(createStripeTransfer).not.toHaveBeenCalled();
  });

  it("skips Transfer creation on mid-retry when transferId exists but invoice was never issued", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(
      buildPayout({
        stripeTransferId: "tr_prev",
        creatorCurrency: "eur",
        creatorCurrencyAmount: 49_500,
        selfBilledInvoice: null,
      }) as never,
    );
    happyPathSetup();

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result).toMatchObject({ kind: "released", transferId: "tr_prev" });
    expect(createStripeTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).toHaveBeenCalledOnce();
  });

  it("returns transfer_failed when Stripe Transfer creation throws a StripeError", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(buildPayout() as never);
    happyPathSetup();
    vi.mocked(createStripeTransfer).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "balance_insufficient",
      message: "Insufficient funds in your platform account",
      requestId: "req_xyz",
    });

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result.kind).toBe("transfer_failed");
    if (result.kind === "transfer_failed") {
      expect(result.reason).toContain("req_xyz");
    }
    expect(updatePayoutTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
    expect(sendPayoutReleasedEmail).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("re-throws non-Stripe errors from Transfer creation", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(buildPayout() as never);
    happyPathSetup();
    vi.mocked(createStripeTransfer).mockRejectedValue(new Error("ECONNRESET"));

    await expect(releasePayout({ payoutId: "po_1" })).rejects.toThrow(
      "ECONNRESET",
    );
    expect(updatePayoutTransfer).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("returns issuance_failed and emits an admin event when self-billed invoice issuance throws", async () => {
    vi.mocked(db.payout.findUnique).mockResolvedValue(buildPayout() as never);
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
    expect(sendPayoutReleasedEmail).not.toHaveBeenCalled();
  });
});
