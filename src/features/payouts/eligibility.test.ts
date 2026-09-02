import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { formatDate } from "@/lib/format";
import {
  creatorPayoutEligibility,
  pendingFundsReason,
  type ReleasablePayoutGateInput,
  releasablePayoutGate,
} from "./eligibility";

afterEach(() => {
  vi.useRealTimers();
});

describe("releasablePayoutGate", () => {
  const happy: ReleasablePayoutGateInput = {
    payout: { stripeTransferId: null },
    invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt: null },
    deliverable: { status: "approved" },
    lineItem: { amount: 1000 },
  };

  it("allows when every gate passes", () => {
    expect(releasablePayoutGate(happy)).toEqual({ eligible: true });
  });

  it("blocks when the payout has already been transferred", () => {
    expect(
      releasablePayoutGate({
        ...happy,
        payout: { stripeTransferId: "tr_123" },
      }),
    ).toEqual({ eligible: false, reason: "Payout already released" });
  });

  it.each([
    "pending",
    "rejected",
    "unknown",
  ])("blocks when the deliverable status is %s (not approved)", (status) => {
    const out = releasablePayoutGate({ ...happy, deliverable: { status } });
    expect(out.eligible).toBe(false);
    if (!out.eligible) expect(out.reason).toMatch(/approve the deliverable/i);
  });

  it("blocks when the deliverable is missing", () => {
    const out = releasablePayoutGate({ ...happy, deliverable: null });
    expect(out.eligible).toBe(false);
    if (!out.eligible) expect(out.reason).toMatch(/approve the deliverable/i);
  });

  it("blocks when invoice is missing", () => {
    expect(releasablePayoutGate({ ...happy, invoice: null })).toEqual({
      eligible: false,
      reason: "Invoice must be paid first",
    });
  });

  it.each([
    "draft",
    "open",
    "uncollectible",
    "void",
  ])("blocks when invoice status is %s (not paid)", (status) => {
    const out = releasablePayoutGate({
      ...happy,
      invoice: { stripeInvoiceStatus: status, fundsAvailableAt: null },
    });
    expect(out.eligible).toBe(false);
    if (!out.eligible) expect(out.reason).toMatch(/paid/i);
  });

  it("blocks while the invoice funds are still pending on the platform balance", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-02T10:00:00.000Z"));
    const fundsAvailableAt = new Date("2026-09-09T00:00:00.000Z");

    expect(
      releasablePayoutGate({
        ...happy,
        invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt },
      }),
    ).toEqual({
      eligible: false,
      reason: `Funds available on ${formatDate(fundsAvailableAt)}`,
    });
  });

  it("allows once the funds-available date has passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-09T00:00:00.000Z"));

    expect(
      releasablePayoutGate({
        ...happy,
        invoice: {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: new Date("2026-09-09T00:00:00.000Z"),
        },
      }),
    ).toEqual({ eligible: true });
  });

  it("blocks when amount is zero or negative", () => {
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: 0 } }).eligible,
    ).toBe(false);
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: -1 } }).eligible,
    ).toBe(false);
  });

  it("blocks when lineItem is null", () => {
    expect(releasablePayoutGate({ ...happy, lineItem: null }).eligible).toBe(
      false,
    );
  });

  it("returns the most actionable reason first (already-released wins over the rest)", () => {
    expect(
      releasablePayoutGate({
        payout: { stripeTransferId: "tr_1" },
        invoice: null,
        deliverable: { status: "pending" },
        lineItem: { amount: 0 },
      }),
    ).toEqual({ eligible: false, reason: "Payout already released" });
  });

  it.each<{
    name: string;
    input: ReleasablePayoutGateInput;
    expected: ReturnType<typeof releasablePayoutGate>;
  }>([
    {
      name: "all gates pass",
      input: happy,
      expected: { eligible: true },
    },
    {
      name: "deliverable not approved blocks before invoice and amount",
      input: {
        ...happy,
        deliverable: { status: "pending" },
        invoice: null,
        lineItem: { amount: 0 },
      },
      expected: {
        eligible: false,
        reason: "Approve the deliverable before releasing this payout",
      },
    },
    {
      name: "invoice unpaid blocks once the deliverable is approved",
      input: {
        ...happy,
        invoice: { stripeInvoiceStatus: "open", fundsAvailableAt: null },
      },
      expected: { eligible: false, reason: "Invoice must be paid first" },
    },
    {
      name: "pending funds block once the invoice is paid",
      input: {
        ...happy,
        invoice: {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
        },
        lineItem: { amount: 0 },
      },
      expected: {
        eligible: false,
        reason: `Funds available on ${formatDate(new Date("2999-01-01T00:00:00.000Z"))}`,
      },
    },
    {
      name: "amount non-positive blocks once deliverable and invoice pass",
      input: { ...happy, lineItem: { amount: 0 } },
      expected: {
        eligible: false,
        reason: "Payout amount must be greater than 0",
      },
    },
    {
      name: "already-released wins over every other failing gate",
      input: {
        payout: { stripeTransferId: "tr_9" },
        invoice: null,
        deliverable: { status: "pending" },
        lineItem: { amount: 0 },
      },
      expected: { eligible: false, reason: "Payout already released" },
    },
  ])("matrix: $name", ({ input, expected }) => {
    expect(releasablePayoutGate(input)).toEqual(expected);
  });
});

describe("pendingFundsReason", () => {
  const now = new Date("2026-09-02T10:00:00.000Z");

  it("returns null when there is no date to wait for", () => {
    expect(pendingFundsReason(null, now)).toBeNull();
    expect(pendingFundsReason(undefined, now)).toBeNull();
  });

  it("returns null once the date has arrived", () => {
    expect(pendingFundsReason(now, now)).toBeNull();
    expect(
      pendingFundsReason(new Date("2026-09-01T10:00:00.000Z"), now),
    ).toBeNull();
  });

  it("names the date while the funds are still pending", () => {
    const later = new Date("2026-09-09T00:00:00.000Z");
    expect(pendingFundsReason(later, now)).toBe(
      `Funds available on ${formatDate(later)}`,
    );
  });
});

describe("creatorPayoutEligibility", () => {
  const verifiedAccount: CreatorStripeAccount = {
    isVerified: true,
    isMerchantActive: true,
    isRecipientActive: true,
    isDetailsSubmitted: true,
    currentlyDue: [],
  };
  const happyCreator = {
    selfBillingAgreedAt: new Date("2026-01-01"),
    taxCountry: "NL",
    organization: { name: "Cool Creator" },
  };

  it("returns eligible when every check passes", () => {
    expect(
      creatorPayoutEligibility({
        creator: happyCreator,
        stripeAccount: verifiedAccount,
      }),
    ).toEqual({ eligible: true });
  });

  it("blocks when the Stripe account is not verified and surfaces the requirements", () => {
    const out = creatorPayoutEligibility({
      creator: happyCreator,
      stripeAccount: {
        ...verifiedAccount,
        isVerified: false,
        currentlyDue: ["external_account"],
      },
    });
    expect(out.eligible).toBe(false);
    if (!out.eligible) {
      expect(out.reason).toContain("Cool Creator");
      expect(out.reason).toContain("external_account");
    }
  });

  it("falls back to 'account not fully configured' when no requirements list", () => {
    const out = creatorPayoutEligibility({
      creator: happyCreator,
      stripeAccount: { ...verifiedAccount, isVerified: false },
    });
    if (!out.eligible) {
      expect(out.reason).toContain("account not fully configured");
    }
  });

  it("blocks when the creator has not agreed to self-billing", () => {
    expect(
      creatorPayoutEligibility({
        creator: { ...happyCreator, selfBillingAgreedAt: null },
        stripeAccount: verifiedAccount,
      }),
    ).toEqual({
      eligible: false,
      reason: "Creator has not agreed to self-billing",
    });
  });

  it("blocks when the creator has no tax country", () => {
    expect(
      creatorPayoutEligibility({
        creator: { ...happyCreator, taxCountry: null },
        stripeAccount: verifiedAccount,
      }),
    ).toEqual({
      eligible: false,
      reason: "Creator has not provided a tax country",
    });
  });
});
