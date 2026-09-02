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

function stage(
  key: LifecycleStageKey,
  ...args: Parameters<typeof deriveLifecycleStages>
) {
  const found = deriveLifecycleStages(...args).find((s) => s.key === key);
  if (!found) throw new Error(`missing stage ${key}`);
  return found;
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
      settled: "pending",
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

  it("moves to settled once the invoice is paid, even while funds clear", () => {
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
      settled: "current",
    });
  });

  it("fills settled by paid-out rows and needs every payout released", () => {
    const settled = stage("settled", {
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
    expect(settled.state).toBe("current");
    expect(settled.fraction).toBe(0.5);
    expect(settled.details).toEqual(["1 of 2 approved", "1 of 2 paid out"]);
  });

  it("keeps binary stages at 0 or 1 with no details", () => {
    const stages = deriveLifecycleStages({
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
      rows: [makeSettlementRow()],
    });
    expect(stages.map((s) => s.fraction)).toEqual([1, 1, 0, 0]);
    expect(stages.slice(0, 3).every((s) => s.details.length === 0)).toBe(true);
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
      settled: "done",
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
      settled: "pending",
    });
  });

  it("never divides by zero on a campaign without rows", () => {
    expect(
      stage("settled", {
        campaignStatus: "active",
        invoice: makeInvoice({ stripeInvoiceStatus: "paid" }),
        rows: [],
      }).fraction,
    ).toBe(0);
  });
});
