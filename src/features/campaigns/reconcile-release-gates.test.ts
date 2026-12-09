import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asCents } from "@/lib/money";

vi.mock("@/features/campaigns/db", () => ({
  getCampaignReconciliationContext: vi.fn(),
  flipCampaignStatus: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  getPaidInvoiceForCampaign: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  getPayoutForRelease: vi.fn(),
  recordPayoutTransferAttempt: vi.fn(),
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
  getStripeAvailableBalance: vi.fn(),
}));

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  issueForPayout: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

vi.mock("@/lib/logger");
vi.mock("@/lib/prisma");

import {
  flipCampaignStatus,
  getCampaignReconciliationContext,
} from "@/features/campaigns/db";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { getPaidInvoiceForCampaign } from "@/features/invoices/db";
import { getPayoutForRelease } from "@/features/payouts/db";
import {
  readCreatorSettlement,
  resolveBrandSideSettlement,
} from "@/features/payouts/settlement";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { issueForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function payoutForRelease(campaign: {
  status: string;
  archivedAt: Date | null;
}) {
  return {
    id: "po_1",
    campaignId: "cmp_1",
    currency: "EUR",
    stripeTransferId: null,
    creatorCurrency: null,
    creatorCurrencyAmount: null,
    selfBilledInvoice: null,
    campaign: {
      id: "cmp_1",
      name: "Spring Drop",
      currency: "EUR",
      invoices: [{ stripeInvoiceStatus: "paid", fundsAvailableAt: null }],
      ...campaign,
    },
    lineItem: {
      id: "li_1",
      amount: 10_000,
      deliverable: { status: "approved" },
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        taxIdTypes: ["nl_vat"],
        taxCountry: "NL",
        selfBillingAgreedAt: new Date("2026-01-01"),
        organization: { name: "Cool Creator" },
      },
    },
  };
}

function setup(campaign: { status: string; archivedAt: Date | null }) {
  resolve(getCampaignReconciliationContext, {
    status: campaign.status,
    lineItems: [
      {
        deliverable: { status: "approved" },
        creator: { payoutMode: "auto" },
        payouts: [{ id: "po_1", stripeTransferId: null }],
      },
    ],
  });
  resolve(getPaidInvoiceForCampaign, { id: "inv_1" });
  resolve(db.deliverable.updateMany, { count: 1 });
  resolve(getPayoutForRelease, payoutForRelease(campaign));
  resolve(flipCampaignStatus, 1);
  resolve(getCreatorStripeAccount, {
    currentlyDue: [],
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    isVerified: true,
  });
  resolve(resolveBrandSideSettlement, {
    kind: "resolved",
    amountCents: 10_000,
    currency: "EUR",
    sourceTransactionId: null,
  });
  vi.mocked(createStripeTransfer).mockResolvedValue({
    id: "tr_1",
    amount: 10_000,
    currency: "eur",
    created: 0,
  } as unknown as Stripe.Transfer as never);
  resolve(readCreatorSettlement, {
    creatorAmountCents: asCents(10_000),
    creatorCurrency: "eur",
  });
  resolve(issueForPayout, { stripeInvoiceId: "in_creator_1" });
}

describe("reconcileCampaign release gates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the transfer for an approved auto-mode payout on an active campaign", async () => {
    setup({ status: "active", archivedAt: null });

    await reconcileCampaign("cmp_1");

    expect(createStripeTransfer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["archived", { status: "active", archivedAt: new Date("2026-01-01") }],
    ["cancelled", { status: "cancelled", archivedAt: null }],
  ])(
    "sends no transfer for a %s campaign with a paid invoice",
    async (_label, campaign) => {
      setup(campaign);

      await reconcileCampaign("cmp_1");

      expect(createStripeTransfer).not.toHaveBeenCalled();
      expect(issueForPayout).not.toHaveBeenCalled();
    },
  );
});
