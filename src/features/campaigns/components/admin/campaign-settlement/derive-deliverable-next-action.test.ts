import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import {
  deriveDeliverableNextAction,
  deriveLockNotice,
} from "./derive-deliverable-next-action";
import { basePayout, makeSettlementRow } from "./fixtures";

const ctx = {
  campaignStatus: "active",
  locked: false,
  brandName: "Northwind Labs",
  amountLabel: "$100.00",
} as const;

const pending = { id: "del_1", status: "pending" } as const;
const approved = { id: "del_1", status: "approved" } as const;

describe("deriveDeliverableNextAction", () => {
  it("asks for approval first and explains what happens next", () => {
    const unpaid = deriveDeliverableNextAction(
      makeSettlementRow({ deliverable: pending }),
      ctx,
    );
    expect(unpaid).toMatchObject({
      tone: "action",
      title: "Approve the deliverable",
      cta: "approve",
    });
    expect(unpaid.description).toContain("Northwind Labs pays the invoice");

    const manualPaid = deriveDeliverableNextAction(
      makeSettlementRow({ deliverable: pending, invoicePaid: true }),
      ctx,
    );
    expect(manualPaid.description).toContain("Release the payout by hand");

    const autoPaid = deriveDeliverableNextAction(
      makeSettlementRow({
        deliverable: pending,
        invoicePaid: true,
        payoutMode: "auto",
      }),
      ctx,
    );
    expect(autoPaid.description).toBe(
      "Approving releases $100.00 to Creator One immediately.",
    );
  });

  it("waits on the brand once approved but unpaid", () => {
    expect(deriveDeliverableNextAction(makeSettlementRow(), ctx)).toMatchObject(
      { tone: "waiting", title: "Waiting on Northwind Labs", cta: null },
    );
  });

  it("flags the payout as blocked when the eligibility gate fails", () => {
    const action = deriveDeliverableNextAction(
      makeSettlementRow({ invoicePaid: true, eligible: false }),
      ctx,
    );
    expect(action).toMatchObject({
      tone: "waiting",
      eyebrow: "Action needed",
      title: "Payout can't be released",
      cta: null,
    });
  });

  it("offers release once approved, paid and eligible, even while funds are still clearing", () => {
    expect(
      deriveDeliverableNextAction(
        makeSettlementRow({
          invoicePaid: true,
          eligible: true,
          fundsAvailableAt: new Date("2099-01-02T00:00:00.000Z"),
        }),
        ctx,
      ),
    ).toMatchObject({
      tone: "action",
      title: "Release the payout",
      cta: "release",
    });
  });

  it("settles after the transfer and flags a failed self-billed invoice", () => {
    expect(
      deriveDeliverableNextAction(
        makeSettlementRow({ payout: { ...basePayout, transferId: "tr_1" } }),
        ctx,
      ),
    ).toMatchObject({ tone: "success", eyebrow: "Settled", cta: null });
    expect(
      deriveDeliverableNextAction(
        makeSettlementRow({
          payout: { ...basePayout, transferId: "tr_1", selfBilling: "failed" },
        }),
        ctx,
      ),
    ).toMatchObject({ tone: "error", cta: "retry" });
  });

  describe("a reversed transfer", () => {
    const reversed = {
      ...basePayout,
      transferId: "tr_1",
      transferAmount: asCents(10_000),
      transferAmountReversed: asCents(10_000),
    };
    const reversedAction = {
      tone: "error",
      eyebrow: "Reversed",
      title: "Payout reversed",
      description:
        "Stripe reversed the transfer. Pay the creator again outside the app.",
      cta: null,
      step: "released",
    };

    it("a fully reversed payout shows Reversed, not Settled, and offers no release", () => {
      expect(
        deriveDeliverableNextAction(
          makeSettlementRow({
            payout: reversed,
            invoicePaid: true,
            eligible: true,
          }),
          ctx,
        ),
      ).toMatchObject(reversedAction);
    });

    it("a reversed payout whose self-billed invoice failed shows Reversed, not Retry", () => {
      expect(
        deriveDeliverableNextAction(
          makeSettlementRow({ payout: { ...reversed, selfBilling: "failed" } }),
          ctx,
        ),
      ).toMatchObject(reversedAction);
    });

    it.each(["completed", "cancelled"] as const)(
      "a reversed payout on a %s campaign shows Reversed",
      (campaignStatus) => {
        expect(
          deriveDeliverableNextAction(makeSettlementRow({ payout: reversed }), {
            ...ctx,
            campaignStatus,
          }),
        ).toMatchObject(reversedAction);
      },
    );

    it("a partly reversed payout still shows Settled", () => {
      expect(
        deriveDeliverableNextAction(
          makeSettlementRow({
            payout: { ...reversed, transferAmountReversed: asCents(4_000) },
          }),
          ctx,
        ),
      ).toMatchObject({
        tone: "success",
        eyebrow: "Settled",
        title: "Payout released",
        cta: null,
      });
    });
  });

  it("offers no approval on an archived campaign that is still active", () => {
    const action = deriveDeliverableNextAction(
      makeSettlementRow({ deliverable: pending }),
      { ...ctx, locked: true },
    );
    expect(action).toMatchObject({ title: "Campaign archived", cta: null });
  });

  it("offers no release on an archived campaign that is still active", () => {
    const action = deriveDeliverableNextAction(
      makeSettlementRow({ invoicePaid: true, eligible: true }),
      { ...ctx, locked: true },
    );
    expect(action).toMatchObject({ title: "Campaign archived", cta: null });
  });

  it("explains an inactive campaign instead of offering actions", () => {
    for (const campaignStatus of ["draft", "cancelled", "completed"] as const) {
      const action = deriveDeliverableNextAction(
        makeSettlementRow({ deliverable: pending }),
        { ...ctx, campaignStatus },
      );
      expect(action.tone).toBe("waiting");
      expect(action.cta).toBeNull();
    }
  });

  it.each([
    {
      rule: "puts approval in the approve step",
      row: { deliverable: pending },
      context: {},
      step: "approved",
      description:
        "The payout stays queued until Northwind Labs pays the invoice.",
    },
    {
      rule: "puts the release in the release step without repeating the amount",
      row: { invoicePaid: true, eligible: true },
      context: {},
      step: "released",
      description: "Approved and the invoice is paid.",
    },
    {
      rule: "puts the retry in the self-billed invoice step",
      row: {
        payout: { ...basePayout, transferId: "tr_1", selfBilling: "failed" },
      },
      context: {},
      step: "selfBilled",
      description:
        "The payout transferred, but the self-billed invoice couldn't be generated.",
    },
    {
      rule: "explains a zero payout in the release step",
      row: { invoicePaid: true, eligible: false },
      context: {},
      step: "released",
      description: "The payout amount must be greater than 0.",
    },
    {
      rule: "asks to unarchive in the approve step before approval",
      row: { deliverable: pending },
      context: { locked: true },
      step: "approved",
      description: "Unarchive the campaign to approve this deliverable.",
    },
    {
      rule: "asks to unarchive in the release step after approval",
      row: { invoicePaid: true, eligible: true },
      context: { locked: true },
      step: "released",
      description: "Unarchive the campaign to release this payout.",
    },
    {
      rule: "keeps the draft sentence in the approve step",
      row: { deliverable: pending },
      context: { campaignStatus: "draft" },
      step: "approved",
      description: "Sign-off opens once the campaign is activated.",
    },
    {
      rule: "drops the draft sentence once the deliverable is approved",
      row: { deliverable: approved },
      context: { campaignStatus: "draft" },
      step: "approved",
      description: null,
    },
    {
      rule: "adds no sentence while waiting on the brand invoice",
      row: {},
      context: {},
      step: null,
      description: null,
    },
    {
      rule: "adds no sentence once the payout is released",
      row: { payout: { ...basePayout, transferId: "tr_1" } },
      context: {},
      step: null,
      description: null,
    },
    {
      rule: "adds no sentence on a cancelled campaign",
      row: { deliverable: pending },
      context: { campaignStatus: "cancelled", locked: true },
      step: null,
      description: null,
    },
  ] as const)("$rule", ({ row, context, step, description }) => {
    expect(
      deriveDeliverableNextAction(makeSettlementRow(row), {
        ...ctx,
        ...context,
      }),
    ).toMatchObject({ step, description });
  });
});

describe("deriveLockNotice", () => {
  const cancelledAt = new Date("2026-11-03T12:00:00.000Z");
  const archivedAt = new Date("2026-11-12T12:00:00.000Z");

  it.each([
    {
      rule: "dates a cancelled campaign",
      campaignStatus: "cancelled",
      cancelledAt,
      archivedAt: null,
      expected:
        "This campaign was cancelled on 3 Nov 2026. The deliverable is read only, and no payout will be released.",
    },
    {
      rule: "leaves out a missing cancel date",
      campaignStatus: "cancelled",
      cancelledAt: null,
      archivedAt: null,
      expected:
        "This campaign was cancelled. The deliverable is read only, and no payout will be released.",
    },
    {
      rule: "prefers the cancel reason when a cancelled campaign is also archived",
      campaignStatus: "cancelled",
      cancelledAt,
      archivedAt,
      expected:
        "This campaign was cancelled on 3 Nov 2026. The deliverable is read only, and no payout will be released.",
    },
    {
      rule: "dates an archived campaign and points at unarchive",
      campaignStatus: "completed",
      cancelledAt: null,
      archivedAt,
      expected:
        "This campaign was archived on 12 Nov 2026. The deliverable is read only. You can still edit the internal notes on the campaign. Unarchive the campaign to edit.",
    },
    {
      rule: "shows nothing on an open campaign",
      campaignStatus: "active",
      cancelledAt: null,
      archivedAt: null,
      expected: null,
    },
  ] as const)(
    "$rule",
    ({ campaignStatus, cancelledAt, archivedAt, expected }) => {
      expect(
        deriveLockNotice({
          campaignStatus,
          cancelledAt,
          archivedAt,
          locale: "en-GB",
        }),
      ).toBe(expected);
    },
  );
});

describe("deliverable on an adjusted invoice", () => {
  it.each(["pending", "approved"] as const)(
    "names the refund or credit blocker for a %s deliverable",
    (status) => {
      const action = deriveDeliverableNextAction(
        makeSettlementRow({
          invoicePaid: true,
          invoiceAdjusted: true,
          deliverable: { id: "del_1", status },
        }),
        {
          campaignStatus: "active",
          locked: false,
          brandName: "Acme",
          amountLabel: "€100.00",
        },
      );
      expect(action.description).toContain("refunded or credited");
    },
  );
});
