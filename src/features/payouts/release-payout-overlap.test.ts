import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  getPayoutForRelease: vi.fn(),
  getPayoutForIssuance: vi.fn(),
  recordPayoutTransferAttempt: vi.fn(),
  recordPayoutTransferRefusal: vi.fn(),
  setPayoutSelfBillingStatus: vi.fn(),
  updatePayoutTransfer: vi.fn(),
}));

vi.mock("@/features/payouts/settlement", () => ({
  readCreatorSettlement: vi.fn(),
  resolveBrandSideSettlement: vi.fn(),
}));

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  getPayoutForIssuance,
  getPayoutForRelease,
  recordPayoutTransferRefusal,
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { releasePayout } from "@/features/payouts/release-payout";
import {
  readCreatorSettlement,
  resolveBrandSideSettlement,
} from "@/features/payouts/settlement";
import { getPlatform } from "@/features/platform/db";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const creator = {
  id: "cr_1",
  stripeAccountId: "acct_1",
  stripeBuyerCustomerId: null,
  taxIdTypes: [],
  taxCountry: "DE",
  selfBillingAgreedAt: new Date("2026-01-01"),
  organization: { name: "Cool Creator" },
};

const campaign = {
  id: "cmp_1",
  referenceId: "REF-1",
  name: "Spring Drop",
  status: "completed",
  archivedAt: null,
  currency: "EUR",
  invoices: [{ stripeInvoiceStatus: "paid", fundsAvailableAt: null }],
};

const lineItem = {
  id: "li_1",
  amount: 50_000,
  description: "Reel post",
  deliverable: { status: "approved" },
  creator,
};

const draftRow = {
  id: "sbi_1",
  payoutId: "po_1",
  stripeInvoiceId: "in_sbi_1",
  stripeAccountId: "acct_1",
  stripeInvoiceStatus: "draft",
};

function payoutIndexViolation() {
  return new Prisma.PrismaClientKnownRequestError(
    "Unique constraint failed on the constraint: `self_billed_invoice_payoutId_key`",
    {
      code: "P2002",
      clientVersion: Prisma.prismaVersion.client,
      meta: { target: "self_billed_invoice_payoutId_key" },
    },
  );
}

function setup() {
  resolve(getPayoutForRelease, {
    id: "po_1",
    campaignId: "cmp_1",
    currency: "EUR",
    stripeTransferId: null,
    creatorCurrency: null,
    creatorCurrencyAmount: null,
    selfBilledInvoice: null,
    campaign,
    lineItem,
  });
  resolve(getPayoutForIssuance, {
    id: "po_1",
    stripeTransferId: "tr_1",
    creatorCurrency: "eur",
    creatorCurrencyAmount: 49_500,
    campaign,
    lineItem,
  });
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
  resolve(readCreatorSettlement, {
    creatorAmountCents: 49_500,
    creatorCurrency: "eur",
  });
  resolve(getPlatform, {
    legalName: "Eggflame",
    contactEmail: "ops@example.com",
    taxId: null,
    taxIdType: null,
    address: null,
  });

  vi.mocked(stripe.transfers.create).mockResolvedValue({
    id: "tr_1",
    amount: 50_000,
    currency: "eur",
    created: 0,
  } as never);
  vi.mocked(stripe.customers.create).mockResolvedValue({
    id: "cus_buyer_1",
  } as never);
  vi.mocked(stripe.invoiceItems.create).mockResolvedValue({} as never);
  vi.mocked(stripe.invoices.create).mockResolvedValue({
    id: "in_sbi_1",
    status: "draft",
    amount_due: 49_500,
    currency: "eur",
  } as never);
  vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue({
    id: "in_sbi_1",
    status: "open",
    number: "SB-0001",
  } as never);
  vi.mocked(stripe.invoices.pay).mockResolvedValue({
    id: "in_sbi_1",
    status: "paid",
    number: "SB-0001",
    amount_due: 49_500,
    currency: "eur",
    status_transitions: { paid_at: 0 },
  } as never);
  vi.mocked(stripe.transfers.update).mockResolvedValue({} as never);

  let stored: typeof draftRow | null = null;
  vi.mocked(db.selfBilledInvoice.findUnique).mockImplementation(
    (async () => stored) as never,
  );
  vi.mocked(db.selfBilledInvoice.create)
    .mockImplementationOnce((async () => {
      stored = draftRow;
      return draftRow;
    }) as never)
    .mockRejectedValueOnce(payoutIndexViolation());
  resolve(db.selfBilledInvoice.update, draftRow);
  resolve(db.deliverable.updateMany, { count: 1 });
}

function idempotencyKeys(fn: unknown) {
  return vi
    .mocked(fn as (...args: unknown[]) => unknown)
    .mock.calls.map((args) => args.at(-1));
}

describe("releasePayout with two overlapping releases of one payout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setup();
    vi.mocked(updatePayoutTransfer).mockResolvedValue(true);
  });

  it("releases once and reports the other call as already released", async () => {
    const results = await Promise.all([
      releasePayout({ payoutId: "po_1" }),
      releasePayout({ payoutId: "po_1" }),
    ]);

    expect(results).toEqual(
      expect.arrayContaining([
        {
          kind: "released",
          payoutId: "po_1",
          transferId: "tr_1",
          amountCents: 50_000,
        },
        { kind: "already_released", payoutId: "po_1", transferId: "tr_1" },
      ]),
    );
    expect(idempotencyKeys(stripe.transfers.create)).toEqual([
      { idempotencyKey: "payout-po_1" },
      { idempotencyKey: "payout-po_1" },
    ]);
    expect(idempotencyKeys(stripe.customers.create)).toEqual([
      {
        stripeAccount: "acct_1",
        idempotencyKey: "creator-cr_1-buyer-customer",
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "creator-cr_1-buyer-customer",
      },
    ]);
    expect(idempotencyKeys(stripe.invoices.create)).toEqual([
      { stripeAccount: "acct_1", idempotencyKey: "payout-po_1-invoice" },
      { stripeAccount: "acct_1", idempotencyKey: "payout-po_1-invoice" },
    ]);
    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledOnce();
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledExactlyOnceWith(
      "po_1",
      "issued",
    );
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("still marks the payout failed and alerts admins on a Stripe issuance error", async () => {
    vi.mocked(db.selfBilledInvoice.create).mockReset();
    resolve(db.selfBilledInvoice.create, draftRow);
    vi.mocked(stripe.invoices.finalizeInvoice).mockRejectedValue({
      type: "StripeAPIError",
      message: "Stripe is down",
    });

    const result = await releasePayout({ payoutId: "po_1" });

    expect(result).toMatchObject({
      kind: "issuance_failed",
      payoutId: "po_1",
      transferId: "tr_1",
    });
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledExactlyOnceWith(
      "po_1",
      "failed",
    );
    expect(emitAdminEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "self_billing_failed",
        entityId: "po_1",
      }),
    );
  });
});

describe("releasePayout with overlapping releases around a short balance", () => {
  const balanceInsufficient = {
    type: "StripeInvalidRequestError",
    code: "balance_insufficient",
    message: "Insufficient funds in your platform account",
    statusCode: 400,
  };

  let row: { transferRefusals: number | null; stripeTransferId: string | null };
  let balanceCents: number;
  let transfersCreated: number;

  function modelStripeIdempotency() {
    const outcomes = new Map<string, "refused" | "created">();
    vi.mocked(stripe.transfers.create).mockImplementation((async (
      params: { amount: number },
      options: { idempotencyKey: string },
    ) => {
      const key = options.idempotencyKey;
      if (!outcomes.has(key)) {
        const covered = balanceCents >= params.amount;
        outcomes.set(key, covered ? "created" : "refused");
        if (covered) {
          balanceCents -= params.amount;
          transfersCreated += 1;
        }
      }
      if (outcomes.get(key) === "refused") throw balanceInsufficient;
      return { id: "tr_1", amount: 50_000, currency: "eur", created: 0 };
    }) as never);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    setup();
    row = { transferRefusals: null, stripeTransferId: null };
    balanceCents = 20_000;
    transfersCreated = 0;
    modelStripeIdempotency();
    vi.mocked(stripe.balance.retrieve).mockImplementation((async () => ({
      available: [{ amount: balanceCents, currency: "eur" }],
    })) as never);
    vi.mocked(getPayoutForRelease).mockImplementation((async () => ({
      id: "po_1",
      campaignId: "cmp_1",
      currency: "EUR",
      creatorCurrency: null,
      creatorCurrencyAmount: null,
      selfBilledInvoice: null,
      campaign,
      lineItem,
      ...row,
    })) as never);
    vi.mocked(recordPayoutTransferRefusal).mockImplementation(
      async (_payoutId, seenRefusals) => {
        if ((row.transferRefusals ?? 0) === seenRefusals) {
          row.transferRefusals = seenRefusals + 1;
        }
      },
    );
    vi.mocked(updatePayoutTransfer).mockImplementation((async (
      _payoutId: string,
      stripeTransferId: string,
    ) => {
      row.stripeTransferId = stripeTransferId;
      return true;
    }) as never);
  });

  it("moves the key one step when two releases are refused on the same key", async () => {
    const results = await Promise.all([
      releasePayout({ payoutId: "po_1" }),
      releasePayout({ payoutId: "po_1" }),
    ]);

    expect(results.map((result) => result.kind)).toEqual([
      "deferred",
      "deferred",
    ]);
    expect(idempotencyKeys(stripe.transfers.create)).toEqual([
      { idempotencyKey: "payout-po_1" },
      { idempotencyKey: "payout-po_1" },
    ]);
    expect(row.transferRefusals).toBe(1);
    expect(transfersCreated).toBe(0);
  });

  it("sends one Transfer when a release that read the old key lands after the new key paid out", async () => {
    let unblockStale: (account: unknown) => void = () => {};
    const account = {
      currentlyDue: [],
      isMerchantActive: true,
      isRecipientActive: true,
      isDetailsSubmitted: true,
      isVerified: true,
    };
    vi.mocked(getCreatorStripeAccount).mockImplementationOnce(
      () =>
        new Promise((resolveAccount) => {
          unblockStale = resolveAccount as (account: unknown) => void;
        }) as never,
    );

    const stale = releasePayout({ payoutId: "po_1" });
    const refused = await releasePayout({ payoutId: "po_1" });
    balanceCents = 100_000;
    const paid = await releasePayout({ payoutId: "po_1" });
    unblockStale(account);
    const late = await stale;

    expect(refused.kind).toBe("deferred");
    expect(paid).toEqual({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 50_000,
    });
    expect(late.kind).toBe("deferred");
    expect(idempotencyKeys(stripe.transfers.create)).toEqual([
      { idempotencyKey: "payout-po_1" },
      { idempotencyKey: "payout-po_1-retry-1" },
      { idempotencyKey: "payout-po_1" },
    ]);
    expect(transfersCreated).toBe(1);
    expect(row.transferRefusals).toBe(1);
  });
});
