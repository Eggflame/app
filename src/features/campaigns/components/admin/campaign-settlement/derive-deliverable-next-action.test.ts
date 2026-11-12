import { describe, expect, it } from "vitest";
import { deriveDeliverableNextAction } from "./derive-deliverable-next-action";
import { basePayout, makeSettlementRow } from "./fixtures";

const ctx = {
  campaignStatus: "active",
  locked: false,
  brandName: "Northwind Labs",
  amountLabel: "$100.00",
} as const;

const pending = { id: "del_1", status: "pending" } as const;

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
});
