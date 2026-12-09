import { describe, expect, it } from "vitest";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { asCents } from "@/lib/money";
import {
  canReleaseBeforeInvoicePaid,
  creatorPayoutEligibility,
  type ReleasablePayoutGateInput,
  releasablePayoutGate,
  releaseBlockers,
} from "./eligibility";

describe("releasablePayoutGate", () => {
  const happy: ReleasablePayoutGateInput = {
    payout: { stripeTransferId: null },
    invoice: {
      stripeInvoiceStatus: "paid",
      fundsAvailableAt: null,
      amountRefunded: null,
      amountCredited: null,
    },
    deliverable: { status: "approved" },
    lineItem: { amount: asCents(1000) },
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

  it.each(["pending", "rejected", "unknown"])(
    "blocks when the deliverable status is %s (not approved)",
    (status) => {
      const out = releasablePayoutGate({ ...happy, deliverable: { status } });
      expect(out.eligible).toBe(false);
      if (!out.eligible) expect(out.reason).toMatch(/approve the deliverable/i);
    },
  );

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

  it.each(["draft", "open", "uncollectible", "void"])(
    "blocks when invoice status is %s (not paid)",
    (status) => {
      const out = releasablePayoutGate({
        ...happy,
        invoice: {
          stripeInvoiceStatus: status,
          fundsAvailableAt: null,
          amountRefunded: null,
          amountCredited: null,
        },
      });
      expect(out.eligible).toBe(false);
      if (!out.eligible) expect(out.reason).toMatch(/paid/i);
    },
  );

  it("allows even while the invoice funds are still pending on the platform balance", () => {
    expect(
      releasablePayoutGate({
        ...happy,
        invoice: {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
          amountRefunded: null,
          amountCredited: null,
        },
      }),
    ).toEqual({ eligible: true });
  });

  describe("refunded or credited brand invoice", () => {
    const REASON =
      "The brand invoice was refunded or credited. Review the campaign before releasing payouts.";
    const paid = {
      stripeInvoiceStatus: "paid",
      fundsAvailableAt: null,
    } as const;

    it.each([
      [1, null],
      [null, 1],
      [2_500, 0],
      [0, 2_500],
    ])(
      "blocks with %s refunded and %s credited",
      (amountRefunded, amountCredited) => {
        expect(
          releasablePayoutGate({
            ...happy,
            invoice: {
              ...paid,
              amountRefunded: asCents(amountRefunded),
              amountCredited: asCents(amountCredited),
            },
          }),
        ).toEqual({ eligible: false, reason: REASON });
      },
    );

    it.each([
      [null, null],
      [0, 0],
    ])(
      "allows with %s refunded and %s credited",
      (amountRefunded, amountCredited) => {
        expect(
          releasablePayoutGate({
            ...happy,
            invoice: {
              ...paid,
              amountRefunded: asCents(amountRefunded),
              amountCredited: asCents(amountCredited),
            },
          }),
        ).toEqual({ eligible: true });
      },
    );

    it("reports an unapproved deliverable before the refund", () => {
      expect(
        releasablePayoutGate({
          ...happy,
          deliverable: { status: "pending" },
          invoice: {
            ...paid,
            amountRefunded: asCents(100),
            amountCredited: null,
          },
        }),
      ).toEqual({
        eligible: false,
        reason: "Approve the deliverable before releasing this payout",
      });
    });
  });

  it("blocks when amount is zero or negative", () => {
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: asCents(0) } })
        .eligible,
    ).toBe(false);
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: asCents(-1) } })
        .eligible,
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
        lineItem: { amount: asCents(0) },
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
        lineItem: { amount: asCents(0) },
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
        invoice: {
          stripeInvoiceStatus: "open",
          fundsAvailableAt: null,
          amountRefunded: null,
          amountCredited: null,
        },
      },
      expected: { eligible: false, reason: "Invoice must be paid first" },
    },
    {
      name: "pending funds do not block once the invoice is paid",
      input: {
        ...happy,
        invoice: {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
          amountRefunded: null,
          amountCredited: null,
        },
      },
      expected: { eligible: true },
    },
    {
      name: "amount non-positive blocks once deliverable and invoice pass",
      input: { ...happy, lineItem: { amount: asCents(0) } },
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
        lineItem: { amount: asCents(0) },
      },
      expected: { eligible: false, reason: "Payout already released" },
    },
  ])("matrix: $name", ({ input, expected }) => {
    expect(releasablePayoutGate(input)).toEqual(expected);
  });
});

describe("releaseBlockers", () => {
  const paidInvoice = {
    stripeInvoiceStatus: "paid",
    fundsAvailableAt: null,
    amountRefunded: null,
    amountCredited: null,
  };
  const happy: ReleasablePayoutGateInput = {
    payout: { stripeTransferId: null },
    invoice: paidInvoice,
    deliverable: { status: "approved" },
    lineItem: { amount: asCents(1000) },
  };

  it("returns no blockers when every gate passes", () => {
    expect(releaseBlockers(happy)).toEqual([]);
  });

  it("lists an unapproved deliverable and an unpaid invoice together, in order", () => {
    expect(
      releaseBlockers({
        ...happy,
        deliverable: { status: "pending" },
        invoice: { ...paidInvoice, stripeInvoiceStatus: "open" },
      }),
    ).toEqual([
      "Approve the deliverable before releasing this payout",
      "Invoice must be paid first",
    ]);
  });

  it("lists every failing gate", () => {
    expect(
      releaseBlockers({
        ...happy,
        deliverable: null,
        invoice: null,
        lineItem: { amount: asCents(0) },
      }),
    ).toEqual([
      "Approve the deliverable before releasing this payout",
      "Invoice must be paid first",
      "Payout amount must be greater than 0",
    ]);
  });

  it("lists a refunded paid invoice after an unapproved deliverable", () => {
    expect(
      releaseBlockers({
        ...happy,
        deliverable: { status: "pending" },
        invoice: { ...paidInvoice, amountRefunded: asCents(100) },
      }),
    ).toEqual([
      "Approve the deliverable before releasing this payout",
      "The brand invoice was refunded or credited. Review the campaign before releasing payouts.",
    ]);
  });

  it("lists a credit note on an unpaid invoice after the payment", () => {
    expect(
      releaseBlockers({
        ...happy,
        invoice: {
          ...paidInvoice,
          stripeInvoiceStatus: "open",
          amountCredited: asCents(100),
        },
      }),
    ).toEqual([
      "Invoice must be paid first",
      "The brand invoice was refunded or credited. Review the campaign before releasing payouts.",
    ]);
  });

  it("reports only the release once the payout is transferred", () => {
    expect(
      releaseBlockers({
        payout: { stripeTransferId: "tr_1" },
        invoice: null,
        deliverable: null,
        lineItem: null,
      }),
    ).toEqual(["Payout already released"]);
  });
});

describe("canReleaseBeforeInvoicePaid", () => {
  const offered = {
    payout: { stripeTransferId: null },
    invoice: {
      stripeInvoiceStatus: "open",
      fundsAvailableAt: null,
      amountRefunded: null,
      amountCredited: null,
    },
    deliverable: { status: "approved" },
    lineItem: { amount: asCents(1000) },
    currency: "EUR",
  };

  it("offers the override on an open invoice with an approved deliverable", () => {
    expect(canReleaseBeforeInvoicePaid(offered)).toBe(true);
    expect(canReleaseBeforeInvoicePaid({ ...offered, currency: "usd" })).toBe(
      true,
    );
  });

  it.each(["paid", "draft", "void", "uncollectible"])(
    "does not offer it on a %s invoice",
    (stripeInvoiceStatus) => {
      expect(
        canReleaseBeforeInvoicePaid({
          ...offered,
          invoice: {
            stripeInvoiceStatus,
            fundsAvailableAt: null,
            amountRefunded: null,
            amountCredited: null,
          },
        }),
      ).toBe(false);
    },
  );

  it("does not offer it without an invoice", () => {
    expect(canReleaseBeforeInvoicePaid({ ...offered, invoice: null })).toBe(
      false,
    );
  });

  it("does not offer it before the deliverable is approved", () => {
    expect(
      canReleaseBeforeInvoicePaid({
        ...offered,
        deliverable: { status: "pending" },
      }),
    ).toBe(false);
    expect(canReleaseBeforeInvoicePaid({ ...offered, deliverable: null })).toBe(
      false,
    );
  });

  it.each([
    [100, null],
    [null, 100],
  ])(
    "does not offer it with %s refunded and %s credited",
    (amountRefunded, amountCredited) => {
      expect(
        canReleaseBeforeInvoicePaid({
          ...offered,
          invoice: {
            stripeInvoiceStatus: "open",
            fundsAvailableAt: null,
            amountRefunded: asCents(amountRefunded),
            amountCredited: asCents(amountCredited),
          },
        }),
      ).toBe(false);
    },
  );

  it("does not offer it once the payout is released", () => {
    expect(
      canReleaseBeforeInvoicePaid({
        ...offered,
        payout: { stripeTransferId: "tr_1" },
      }),
    ).toBe(false);
  });

  it("does not offer it for a zero amount", () => {
    expect(
      canReleaseBeforeInvoicePaid({
        ...offered,
        lineItem: { amount: asCents(0) },
      }),
    ).toBe(false);
  });

  it("does not offer it for a currency Stripe does not hold on the balance", () => {
    expect(canReleaseBeforeInvoicePaid({ ...offered, currency: "GBP" })).toBe(
      false,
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
