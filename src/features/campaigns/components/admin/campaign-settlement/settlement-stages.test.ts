import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { basePayout, makeSettlementRow } from "./fixtures";
import { deriveRailAmount, deriveSettlementStages } from "./settlement-stages";

const noDates = { approvedAt: null, releasedAt: null, invoicedAt: null };

const params = (
  overrides: Partial<Parameters<typeof deriveSettlementStages>[1]> = {},
) => ({
  active: false,
  releasing: false,
  amountLabel: "$100.00",
  estimate: null,
  invoiceHref: null,
  dates: noDates,
  locale: "en-GB",
  ...overrides,
});

const approvedRow = {
  deliverable: { id: "del_1", status: "approved" },
} as const;
const pendingRow = { deliverable: { id: "del_1", status: "pending" } } as const;
const releasedPayout = {
  ...basePayout,
  transferId: "tr_1",
  transferUrl: "https://dashboard.stripe.com/connect/transfers/tr_1",
  transferAmount: asCents(259_248),
  transferCurrency: "usd",
};

describe("deriveSettlementStages: approved", () => {
  it.each([
    {
      rule: "shows the approval date once approved",
      approvedAt: new Date("2026-10-28T12:00:00.000Z"),
      expected: { state: "done", fact: "28 Oct 2026" },
    },
    {
      rule: "leaves out a missing approval date",
      approvedAt: null,
      expected: { state: "done", fact: null },
    },
  ])("$rule", ({ approvedAt, expected }) => {
    const row = makeSettlementRow(approvedRow);
    expect(
      deriveSettlementStages(row, params({ dates: { ...noDates, approvedAt } }))
        .approved,
    ).toEqual(expected);
  });

  it("is current with a review prompt while pending on an active campaign", () => {
    const row = makeSettlementRow(pendingRow);
    expect(
      deriveSettlementStages(row, params({ active: true })).approved,
    ).toEqual({ state: "current", fact: "Waiting on your review" });
  });

  it("is pending with no fact while pending on an inactive campaign", () => {
    const row = makeSettlementRow(pendingRow);
    expect(
      deriveSettlementStages(row, params({ active: false })).approved,
    ).toEqual({ state: "pending", fact: null });
  });
});

describe("deriveSettlementStages: released", () => {
  it.each([
    {
      rule: "shows the release date and the credited amount",
      releasedAt: new Date("2026-11-10T12:00:00.000Z"),
      fact: "10 Nov 2026 · $2,592.48 credited",
    },
    {
      rule: "leaves out a missing release date",
      releasedAt: null,
      fact: "$2,592.48 credited",
    },
  ])("$rule once released", ({ releasedAt, fact }) => {
    const row = makeSettlementRow({ ...approvedRow, payout: releasedPayout });
    expect(
      deriveSettlementStages(row, params({ dates: { ...noDates, releasedAt } }))
        .released,
    ).toEqual({
      state: "done",
      fact,
      transferUrl: "https://dashboard.stripe.com/connect/transfers/tr_1",
    });
  });

  it("falls back to the campaign amount when the transfer amount is unknown", () => {
    const row = makeSettlementRow({
      ...approvedRow,
      payout: { ...basePayout, transferId: "tr_1" },
    });
    expect(deriveSettlementStages(row, params()).released).toMatchObject({
      state: "done",
      fact: "$100.00 credited",
    });
  });

  it("is loading while a release is in flight", () => {
    const row = makeSettlementRow({
      ...approvedRow,
      invoicePaid: true,
      eligible: true,
    });
    expect(
      deriveSettlementStages(row, params({ releasing: true })).released,
    ).toEqual({ state: "loading", fact: "Transferring…" });
  });

  it.each([
    {
      rule: "prefixes the estimate before approval",
      invoicePaid: true,
      estimate: "≈ $2,592.48",
      fact: "≈ $2,592.48 · after approval",
    },
    {
      rule: "adds invoice payment while the invoice is unpaid",
      invoicePaid: false,
      estimate: "≈ $2,592.48",
      fact: "≈ $2,592.48 · after approval and invoice payment",
    },
    {
      rule: "capitalizes the state without an estimate",
      invoicePaid: true,
      estimate: null,
      fact: "After approval",
    },
  ])("is pending and $rule", ({ invoicePaid, estimate, fact }) => {
    const row = makeSettlementRow({ ...pendingRow, invoicePaid });
    expect(deriveSettlementStages(row, params({ estimate })).released).toEqual({
      state: "pending",
      fact,
    });
  });

  it.each([
    { estimate: "≈ $2,592.48", lead: "≈ $2,592.48 · waiting on the" },
    { estimate: null, lead: "Waiting on the" },
  ])(
    "is waiting on the brand invoice once approved but unpaid (estimate $estimate)",
    ({ estimate, lead }) => {
      const row = makeSettlementRow({ ...approvedRow, invoicePaid: false });
      expect(
        deriveSettlementStages(
          row,
          params({ estimate, invoiceHref: "/admin/invoices/inv_1" }),
        ).released,
      ).toEqual({
        state: "waiting",
        lead,
        invoiceHref: "/admin/invoices/inv_1",
      });
    },
  );

  it.each([
    {
      rule: "releasable once approved and invoice-paid",
      eligible: true,
      fundsAvailableAt: null,
      ineligibleReason: null,
    },
    {
      rule: "releasable even while the funds-available date is in the future",
      eligible: true,
      fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
      ineligibleReason: null,
    },
    {
      rule: "not releasable when the eligibility gate fails",
      eligible: false,
      fundsAvailableAt: null,
      ineligibleReason: "Payout amount must be greater than 0",
    },
  ])(
    "is current and $rule",
    ({ eligible, fundsAvailableAt, ineligibleReason }) => {
      const row = makeSettlementRow({
        ...approvedRow,
        invoicePaid: true,
        eligible,
        fundsAvailableAt,
      });
      expect(
        deriveSettlementStages(row, params({ estimate: "≈ $2,592.48" }))
          .released,
      ).toEqual({
        state: "current",
        fact: "≈ $2,592.48 · invoice paid",
        releasable: eligible,
        ineligibleReason,
      });
    },
  );

  it.each([
    { rule: "before approval", deliverable: pendingRow.deliverable },
    { rule: "after approval", deliverable: approvedRow.deliverable },
  ])(
    "is pending with no fact on a cancelled campaign $rule",
    ({ deliverable }) => {
      const row = makeSettlementRow({
        deliverable,
        invoicePaid: true,
        eligible: true,
        campaignCancelled: true,
      });
      expect(
        deriveSettlementStages(row, params({ estimate: "≈ $2,592.48" }))
          .released,
      ).toEqual({ state: "pending", fact: null });
    },
  );
});

describe("deriveSettlementStages: selfBilled", () => {
  it.each([
    {
      rule: "the issue date and invoice number",
      payout: {
        ...basePayout,
        selfBilling: "issued",
        selfBilledUrl: "https://dashboard.stripe.com/invoices/inv_1",
        selfBilledNumber: "INV-001",
      },
      invoicedAt: new Date("2026-11-10T12:00:00.000Z"),
      expected: {
        state: "done",
        fact: "10 Nov 2026",
        invoiceUrl: "https://dashboard.stripe.com/invoices/inv_1",
        invoiceNumber: "INV-001",
      },
    },
    {
      rule: "no date or number when they are missing",
      payout: { ...basePayout, selfBilling: "issued" },
      invoicedAt: null,
      expected: {
        state: "done",
        fact: null,
        invoiceUrl: null,
        invoiceNumber: null,
      },
    },
  ] as const)(
    "is done with $rule once issued",
    ({ payout, invoicedAt, expected }) => {
      const row = makeSettlementRow({ payout });
      expect(
        deriveSettlementStages(
          row,
          params({ dates: { ...noDates, invoicedAt } }),
        ).selfBilled,
      ).toEqual(expected);
    },
  );

  it("is an error once issuance fails", () => {
    const row = makeSettlementRow({
      payout: { ...basePayout, selfBilling: "failed" },
    });
    expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
      state: "error",
      fact: "Issuance failed after the transfer",
    });
  });

  it.each([
    { campaignCancelled: false, fact: "Issues automatically after release" },
    { campaignCancelled: true, fact: null },
  ])(
    "is pending before the payout releases (cancelled $campaignCancelled)",
    ({ campaignCancelled, fact }) => {
      const row = makeSettlementRow({ campaignCancelled });
      expect(deriveSettlementStages(row, params()).selfBilled).toEqual({
        state: "pending",
        fact,
      });
    },
  );
});

describe("a fully reversed transfer", () => {
  const reversedPayout = {
    ...releasedPayout,
    transferAmountReversed: releasedPayout.transferAmount,
  };

  it("a fully reversed payout shows a Reversed stage, not Released", () => {
    const stages = deriveSettlementStages(
      makeSettlementRow({ ...approvedRow, payout: reversedPayout }),
      params(),
    );
    expect(stages.released).toEqual({
      state: "error",
      fact: "$2,592.48 reversed",
      transferUrl: "https://dashboard.stripe.com/connect/transfers/tr_1",
    });
    expect(stages.selfBilled).toEqual({ state: "pending", fact: null });
  });

  it("a fully reversed payout says the transfer was reversed, not paid", () => {
    expect(
      deriveRailAmount(makeSettlementRow({ payout: reversedPayout })),
    ).toEqual({
      caption: "Transfer to Creator One reversed",
      tone: "destructive",
      struck: false,
    });
  });

  it("a partly reversed payout still shows Released and paid", () => {
    const row = makeSettlementRow({
      ...approvedRow,
      payout: { ...releasedPayout, transferAmountReversed: asCents(1_000) },
    });
    expect(deriveSettlementStages(row, params()).released.state).toBe("done");
    expect(deriveRailAmount(row).caption).toBe("Paid to Creator One");
  });
});

describe("deriveRailAmount", () => {
  it.each([
    {
      rule: "names a manual release before payout",
      overrides: {},
      expected: {
        caption: "Payout to Creator One, manual release",
        tone: "muted",
        struck: false,
      },
    },
    {
      rule: "names an auto release before payout",
      overrides: { payoutMode: "auto" },
      expected: {
        caption: "Payout to Creator One, auto on release",
        tone: "muted",
        struck: false,
      },
    },
    {
      rule: "says paid after payout",
      overrides: { payout: releasedPayout },
      expected: {
        caption: "Paid to Creator One",
        tone: "muted",
        struck: false,
      },
    },
    {
      rule: "strikes the amount on a cancelled campaign",
      overrides: { campaignCancelled: true },
      expected: { caption: null, tone: "muted", struck: true },
    },
    {
      rule: "keeps paid over cancelled once released",
      overrides: { campaignCancelled: true, payout: releasedPayout },
      expected: {
        caption: "Paid to Creator One",
        tone: "muted",
        struck: false,
      },
    },
    {
      rule: "flags a failed self-billed invoice",
      overrides: {
        payout: { ...releasedPayout, selfBilling: "failed" },
      },
      expected: {
        caption: "Paid to Creator One. Self-billed invoice failed.",
        tone: "destructive",
        struck: false,
      },
    },
  ] as const)("$rule", ({ overrides, expected }) => {
    expect(deriveRailAmount(makeSettlementRow(overrides))).toEqual(expected);
  });
});
