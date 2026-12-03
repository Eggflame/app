import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

vi.mock("@/features/payouts/db", () => ({
  claimPayoutTransfer: vi.fn(),
  getPayoutByTransferId: vi.fn(),
  getPayoutForRelease: vi.fn(),
  releasePayoutTransferClaim: vi.fn(),
  setPayoutSelfBillingStatus: vi.fn(),
}));

vi.mock("@/features/payouts/settlement", () => ({
  readCreatorSettlement: vi.fn(),
}));

vi.mock("@/features/payouts/stripe", () => ({
  extractStripeTransferFields: vi.fn(() => ({
    stripeTransferAmount: 50_000,
    stripeTransferCurrency: "eur",
    stripeTransferCreatedAt: new Date(0),
  })),
  tagTransferWithPayout: vi.fn(),
}));

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  draftForPayout: vi.fn(),
  issueForPayout: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  claimPayoutTransfer,
  getPayoutByTransferId,
  getPayoutForRelease,
  releasePayoutTransferClaim,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import {
  checkTransferLink,
  linkPayoutTransfer,
} from "@/features/payouts/link-transfer";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import { tagTransferWithPayout } from "@/features/payouts/stripe";
import {
  draftForPayout,
  issueForPayout,
} from "@/features/self-billed-invoices/issue-for-payout";
import { stripe } from "@/lib/stripe";
import { reject, resolve } from "@/test/helpers";

const ACCOUNT = "acct_creator";

function buildPayout(overrides: Record<string, unknown> = {}) {
  return {
    id: "po_1",
    campaignId: "cmp_1",
    currency: "EUR",
    stripeTransferId: null,
    campaign: {
      id: "cmp_1",
      name: "Spring Drop",
      currency: "EUR",
      status: "active",
      archivedAt: null,
    },
    lineItem: {
      amount: 50_000,
      creator: { id: "cr_1", stripeAccountId: ACCOUNT },
    },
    ...overrides,
  };
}

function buildTransfer(overrides: Record<string, unknown> = {}) {
  return {
    id: "tr_1",
    object: "transfer",
    amount: 50_000,
    amount_reversed: 0,
    currency: "eur",
    destination: ACCOUNT,
    destination_payment: { id: "py_1", amount: 50_000, currency: "eur" },
    metadata: {},
    reversed: false,
    created: 0,
    ...overrides,
  };
}

function setTransfer(overrides: Record<string, unknown> = {}) {
  vi.mocked(stripe.transfers.retrieve).mockResolvedValue(
    buildTransfer(overrides) as never,
  );
}

const input = { payoutId: "po_1", transferId: "tr_1" };

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getPayoutForRelease, buildPayout());
  resolve(getPayoutByTransferId, null);
  resolve(claimPayoutTransfer, true);
  resolve(tagTransferWithPayout, undefined);
  setTransfer();
  resolve(readCreatorSettlement, {
    creatorAmountCents: 50_000,
    creatorCurrency: "eur",
    exchangeRate: 1,
  });
  resolve(issueForPayout, { stripeInvoiceId: "in_1", transferId: "tr_1" });
  resolve(draftForPayout, { stripeInvoiceId: "in_draft", transferId: "tr_1" });
});

function expectNothingWritten() {
  expect(tagTransferWithPayout).not.toHaveBeenCalled();
  expect(claimPayoutTransfer).not.toHaveBeenCalled();
  expect(issueForPayout).not.toHaveBeenCalled();
  expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
}

describe("campaign lock", () => {
  it.each([
    ["cancelled", { status: "cancelled", archivedAt: null }],
    ["archived", { status: "active", archivedAt: new Date("2026-07-01") }],
  ])(
    "rejects a payout of a %s campaign before Stripe and the claim",
    async (_label, lock) => {
      resolve(
        getPayoutForRelease,
        buildPayout({
          campaign: {
            id: "cmp_1",
            name: "Spring Drop",
            currency: "EUR",
            ...lock,
          },
        }),
      );

      const result = await linkPayoutTransfer(input);

      expect(result).toEqual({
        kind: "rejected",
        payoutId: "po_1",
        transferId: "tr_1",
        reason: LOCKED_CAMPAIGN_MESSAGE,
      });
      expect(stripe.transfers.retrieve).not.toHaveBeenCalled();
      expect(claimPayoutTransfer).not.toHaveBeenCalled();
      expect(tagTransferWithPayout).not.toHaveBeenCalled();
    },
  );
});

describe("linkPayoutTransfer guards", () => {
  it("rejects a payout that does not exist", async () => {
    resolve(getPayoutForRelease, null);

    const result = await linkPayoutTransfer(input);

    expect(result).toEqual({
      kind: "rejected",
      payoutId: "po_1",
      transferId: "tr_1",
      reason: "Payout not found",
    });
    expectNothingWritten();
  });

  it("rejects a creator with no Stripe account", async () => {
    resolve(
      getPayoutForRelease,
      buildPayout({
        lineItem: { amount: 50_000, creator: { stripeAccountId: null } },
      }),
    );

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "The creator has no connected Stripe account",
    });
    expectNothingWritten();
  });

  it("rejects a payout that already has a transfer", async () => {
    resolve(getPayoutForRelease, buildPayout({ stripeTransferId: "tr_old" }));

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "This payout is already linked to transfer tr_old",
    });
    expect(stripe.transfers.retrieve).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it("rejects a transfer already linked to another payout", async () => {
    resolve(getPayoutByTransferId, { id: "po_other" });

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "Transfer tr_1 is already linked to payout po_other",
    });
    expect(stripe.transfers.retrieve).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it("rejects a transfer that is missing on Stripe", async () => {
    reject(stripe.transfers.retrieve, {
      type: "StripeInvalidRequestError",
      code: "resource_missing",
      message: "No such transfer: 'tr_1'",
    });

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "Transfer tr_1 does not exist on Stripe",
    });
    expectNothingWritten();
  });

  it("rethrows any other Stripe failure", async () => {
    const error = { type: "StripeAPIError", message: "boom" };
    reject(stripe.transfers.retrieve, error);

    await expect(linkPayoutTransfer(input)).rejects.toBe(error);
    expectNothingWritten();
  });

  it("rejects a transfer to a different connected account", async () => {
    setTransfer({ destination: "acct_someone_else" });

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: `Transfer tr_1 went to acct_someone_else, not to this creator's connected account ${ACCOUNT}`,
    });
    expectNothingWritten();
  });

  it("reads an expanded destination account by its id", async () => {
    setTransfer({ destination: { id: ACCOUNT, object: "account" } });

    const result = await linkPayoutTransfer(input);

    expect(result.kind).toBe("linked");
  });

  it("rejects a transfer tagged with a different payout", async () => {
    setTransfer({ metadata: { payout_id: "po_other" } });

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "Transfer tr_1 is tagged with payout po_other",
    });
    expectNothingWritten();
  });

  it("accepts a transfer already tagged with this payout", async () => {
    setTransfer({ metadata: { payout_id: "po_1" } });

    const result = await linkPayoutTransfer(input);

    expect(result.kind).toBe("linked");
  });

  it.each([
    ["reversed", { reversed: true, amount_reversed: 50_000 }],
    ["partly reversed", { reversed: false, amount_reversed: 100 }],
  ])("rejects a %s transfer", async (_label, overrides) => {
    setTransfer(overrides);

    const result = await linkPayoutTransfer(input);

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "Transfer tr_1 has been reversed",
    });
    expectNothingWritten();
  });
});

describe("checkTransferLink", () => {
  it("returns the transfer and settlement without writing", async () => {
    const result = await checkTransferLink(input);

    expect(result).toMatchObject({
      kind: "ready",
      stripeAccountId: ACCOUNT,
      transfer: { id: "tr_1" },
      settlement: { creatorAmountCents: 50_000, creatorCurrency: "eur" },
    });
    expect(stripe.transfers.retrieve).toHaveBeenCalledWith("tr_1", {
      expand: ["destination_payment"],
    });
    expect(readCreatorSettlement).toHaveBeenCalledWith({
      transfer: expect.objectContaining({ id: "tr_1" }),
      stripeAccountId: ACCOUNT,
    });
    expectNothingWritten();
  });
});

describe("linkPayoutTransfer", () => {
  it("claims the payout, then tags the transfer on Stripe and issues", async () => {
    const result = await linkPayoutTransfer(input);

    expect(result).toEqual({
      kind: "linked",
      payoutId: "po_1",
      campaignId: "cmp_1",
      transferId: "tr_1",
      stripeInvoiceId: "in_1",
    });
    expect(tagTransferWithPayout).toHaveBeenCalledWith({
      transferId: "tr_1",
      campaignId: "cmp_1",
      payoutId: "po_1",
    });
    expect(claimPayoutTransfer).toHaveBeenCalledWith(
      "po_1",
      "tr_1",
      {
        stripeTransferAmount: 50_000,
        stripeTransferCurrency: "eur",
        stripeTransferCreatedAt: new Date(0),
      },
      { creatorCurrency: "eur", creatorCurrencyAmount: 50_000 },
      undefined,
    );
    expect(issueForPayout).toHaveBeenCalledWith({
      payoutId: "po_1",
      vatTreatment: undefined,
    });

    const [claimed] = vi.mocked(claimPayoutTransfer).mock.invocationCallOrder;
    const [tagged] = vi.mocked(tagTransferWithPayout).mock.invocationCallOrder;
    const [issued] = vi.mocked(issueForPayout).mock.invocationCallOrder;
    expect(claimed).toBeLessThan(tagged ?? 0);
    expect(tagged).toBeLessThan(issued ?? 0);
    expect(releasePayoutTransferClaim).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
  });

  it("stores the inclusive VAT treatment on the payout in the claim", async () => {
    await linkPayoutTransfer({ ...input, vatTreatment: "nl_vat_inclusive" });

    expect(claimPayoutTransfer).toHaveBeenCalledWith(
      "po_1",
      "tr_1",
      expect.anything(),
      expect.anything(),
      "nl_vat_inclusive",
    );
  });

  it("stores no override when the link carries no treatment", async () => {
    await linkPayoutTransfer(input);

    expect(vi.mocked(claimPayoutTransfer).mock.calls[0]?.[4]).toBeUndefined();
  });

  it("passes the inclusive VAT treatment to issuance", async () => {
    await linkPayoutTransfer({ ...input, vatTreatment: "nl_vat_inclusive" });

    expect(issueForPayout).toHaveBeenCalledWith({
      payoutId: "po_1",
      vatTreatment: "nl_vat_inclusive",
    });
  });

  it("stops at a draft when asked", async () => {
    const result = await linkPayoutTransfer({ ...input, issuance: "draft" });

    expect(result).toMatchObject({
      kind: "linked",
      stripeInvoiceId: "in_draft",
    });
    expect(draftForPayout).toHaveBeenCalledWith({
      payoutId: "po_1",
      vatTreatment: undefined,
    });
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("rejects when another link claimed the payout or the transfer first", async () => {
    resolve(claimPayoutTransfer, false);

    const result = await linkPayoutTransfer(input);

    expect(result).toEqual({
      kind: "rejected",
      payoutId: "po_1",
      transferId: "tr_1",
      reason:
        "Another link for this payout or this transfer finished first. Reload the payout and check it before you try again.",
    });
    expect(tagTransferWithPayout).not.toHaveBeenCalled();
    expect(issueForPayout).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
  });

  it("releases the claim when tagging the transfer fails", async () => {
    reject(tagTransferWithPayout, new Error("Stripe down"));

    await expect(linkPayoutTransfer(input)).rejects.toThrow("Stripe down");
    expect(releasePayoutTransferClaim).toHaveBeenCalledWith("po_1", "tr_1");
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("keeps the link and marks the payout retryable when issuance fails", async () => {
    reject(issueForPayout, new Error("invoice item failed"));

    const result = await linkPayoutTransfer(input);

    expect(result).toEqual({
      kind: "issuance_failed",
      payoutId: "po_1",
      campaignId: "cmp_1",
      transferId: "tr_1",
      reason:
        "Transfer linked, but the self-billed invoice could not be issued. The payout is marked retryable.",
    });
    expect(claimPayoutTransfer).toHaveBeenCalledTimes(1);
    expect(releasePayoutTransferClaim).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "failed");
    expect(emitAdminEvent).toHaveBeenCalledWith({
      type: "self_billing_failed",
      title: "Self-billed invoice issuance failed for Spring Drop",
      body: "Self-billed invoice issuance failed after linking a transfer. The transfer link is kept; the payout is marked retryable.",
      entity: "payout",
      entityId: "po_1",
    });
  });
});
