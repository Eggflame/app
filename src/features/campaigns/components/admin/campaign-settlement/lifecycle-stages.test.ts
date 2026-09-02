import { describe, expect, it } from "vitest";
import { basePayout, makeInvoice, makeSettlementRow } from "./fixtures";
import {
  deriveLifecycleStages,
  type LifecycleStageKey,
  type LifecycleStageState,
} from "./lifecycle-stages";

function states(
  ...args: Parameters<typeof deriveLifecycleStages>
): Record<LifecycleStageKey, LifecycleStageState> {
  const stages = deriveLifecycleStages(...args);
  return Object.fromEntries(stages.map((s) => [s.key, s.state])) as Record<
    LifecycleStageKey,
    LifecycleStageState
  >;
}

const pendingDeliverable = { id: "del_1", status: "pending" } as const;
const releasedPayout = { ...basePayout, transferId: "tr_1" };

describe("deriveLifecycleStages", () => {
  it("marks an activated campaign with an open invoice as waiting on payment", () => {
    expect(
      states({
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
        rows: [makeSettlementRow({ deliverable: pendingDeliverable })],
      }),
    ).toEqual({
      activated: "done",
      "invoice-sent": "done",
      "invoice-paid": "current",
      "deliverables-approved": "pending",
      "payouts-released": "pending",
    });
  });

  it("treats a Stripe draft invoice as not sent yet", () => {
    const stages = states({
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
      rows: [makeSettlementRow()],
    });
    expect(stages["invoice-sent"]).toBe("current");
    expect(stages["invoice-paid"]).toBe("pending");
  });

  it("keeps invoice paid done and moves to payouts when funds are still clearing", () => {
    expect(
      states({
        campaignStatus: "active",
        invoice: makeInvoice({
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: new Date("2099-01-01T00:00:00.000Z"),
        }),
        rows: [makeSettlementRow()],
      }),
    ).toEqual({
      activated: "done",
      "invoice-sent": "done",
      "invoice-paid": "done",
      "deliverables-approved": "done",
      "payouts-released": "current",
    });
  });

  it("judges approval independently of payment", () => {
    const stages = states({
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
      rows: [makeSettlementRow()],
    });
    expect(stages["invoice-paid"]).toBe("current");
    expect(stages["deliverables-approved"]).toBe("done");
  });

  it("needs every deliverable approved and every payout released", () => {
    const stages = states({
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
      rows: [
        makeSettlementRow({ payout: releasedPayout }),
        makeSettlementRow({
          lineItemId: "li_2",
          deliverable: pendingDeliverable,
        }),
      ],
    });
    expect(stages["deliverables-approved"]).toBe("current");
    expect(stages["payouts-released"]).toBe("pending");
  });

  it("marks a fully settled campaign done end to end", () => {
    expect(
      states({
        campaignStatus: "completed",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows: [makeSettlementRow({ payout: releasedPayout })],
      }),
    ).toEqual({
      activated: "done",
      "invoice-sent": "done",
      "invoice-paid": "done",
      "deliverables-approved": "done",
      "payouts-released": "done",
    });
  });

  it("stops a cancelled campaign at the stage it never reached", () => {
    expect(
      states({
        campaignStatus: "cancelled",
        invoice: makeInvoice({ stripeInvoiceStatus: "void" }),
        rows: [makeSettlementRow({ deliverable: pendingDeliverable })],
      }),
    ).toEqual({
      activated: "done",
      "invoice-sent": "done",
      "invoice-paid": "stopped",
      "deliverables-approved": "pending",
      "payouts-released": "pending",
    });
  });

  it("reports progress counts on the stages that are still open", () => {
    const stages = deriveLifecycleStages({
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
      rows: [
        makeSettlementRow({ payout: releasedPayout }),
        makeSettlementRow({
          lineItemId: "li_2",
          deliverable: pendingDeliverable,
        }),
      ],
    });
    expect(stages.find((s) => s.key === "deliverables-approved")?.fact).toBe(
      "1 of 2",
    );
    expect(stages.find((s) => s.key === "payouts-released")?.fact).toBe(
      "1 of 2",
    );
    expect(stages.find((s) => s.key === "invoice-paid")?.fact).toBeNull();
  });
});
