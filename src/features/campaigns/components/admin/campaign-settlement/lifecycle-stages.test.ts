import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/format";
import { basePayout, makeInvoice, makeSettlementRow } from "./fixtures";
import {
  deriveLifecycleStages,
  type LifecycleStageKey,
  type LifecycleStageState,
} from "./lifecycle-stages";

type Input = Parameters<typeof deriveLifecycleStages>[0];

const base: Pick<
  Input,
  "activatedAt" | "brandName" | "invoiceTotal" | "locale"
> = {
  activatedAt: new Date("2026-01-02T00:00:00.000Z"),
  brandName: "Northwind Labs",
  invoiceTotal: 12_000,
  locale: "en-US",
};

function states(
  input: Omit<Input, keyof typeof base> & Partial<typeof base>,
): Record<LifecycleStageKey, LifecycleStageState> {
  const stages = deriveLifecycleStages({ ...base, ...input });
  return Object.fromEntries(stages.map((s) => [s.key, s.state])) as Record<
    LifecycleStageKey,
    LifecycleStageState
  >;
}

function stage(
  key: LifecycleStageKey,
  input: Omit<Input, keyof typeof base> & Partial<typeof base>,
) {
  const found = deriveLifecycleStages({ ...base, ...input }).find(
    (s) => s.key === key,
  );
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
      "invoice-paid": "waiting",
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

  it("moves to payouts once the invoice is paid, even while funds clear", () => {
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

  it("fills the payouts stage by released rows and needs every one released", () => {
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
    expect(settled.caption).toBe("1 of 2");
  });

  it("keeps binary stages at 0 or 1", () => {
    const stages = deriveLifecycleStages({
      ...base,
      campaignStatus: "active",
      invoice: makeInvoice({ stripeInvoiceStatus: "open" }),
      rows: [makeSettlementRow()],
    });
    expect(stages.map((s) => s.fraction)).toEqual([1, 1, 0, 0]);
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
    const input = {
      campaignStatus: "cancelled" as const,
      invoice: makeInvoice({
        stripeInvoiceStatus: "void",
        stripeInvoiceDueDate: new Date("2026-01-31T00:00:00.000Z"),
      }),
      rows: [makeSettlementRow({ deliverable: pendingDeliverable })],
    };
    expect(states(input)).toEqual({
      activated: "done",
      "invoice-sent": "done",
      "invoice-paid": "stopped",
      settled: "pending",
    });
    expect(stage("invoice-sent", input).caption).toBe(
      formatCurrency(12_000, "usd"),
    );
    expect(stage("invoice-paid", input).caption).toBe("Cancelled here");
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

  describe("captions", () => {
    const openInvoice = makeInvoice({
      stripeInvoiceStatus: "open",
      stripeInvoiceDueDate: new Date("2026-01-31T00:00:00.000Z"),
    });
    const rows = [makeSettlementRow({ deliverable: pendingDeliverable })];

    it("dates activation and prices the sent invoice with its due date", () => {
      const stages = deriveLifecycleStages({
        ...base,
        campaignStatus: "active",
        invoice: openInvoice,
        rows,
      });
      expect(stages.map((s) => s.caption)).toEqual([
        "Jan 2, 2026",
        `${formatCurrency(12_000, "usd")} · due Jan 31, 2026`,
        "Waiting on Northwind Labs",
        "0 of 1",
      ]);
    });

    it("falls back to the invoice date when a legacy campaign has no activatedAt", () => {
      expect(
        stage("activated", {
          campaignStatus: "active",
          activatedAt: null,
          invoice: openInvoice,
          rows,
        }).caption,
      ).toBe("Jan 1, 2026");
    });

    it("drops the due date and dates the payment once the invoice is paid", () => {
      const stages = deriveLifecycleStages({
        ...base,
        campaignStatus: "active",
        invoice: makeInvoice({
          stripeInvoiceStatus: "paid",
          stripeInvoiceDueDate: new Date("2026-01-31T00:00:00.000Z"),
          stripeInvoicePaidAt: new Date("2026-01-20T00:00:00.000Z"),
        }),
        rows,
      });
      expect(stages[1].caption).toBe(formatCurrency(12_000, "usd"));
      expect(stages[2].caption).toBe("Jan 20, 2026");
      expect(stages[3].caption).toBe("0 of 1");
    });

    it("explains a missing or draft invoice", () => {
      expect(
        stage("invoice-sent", { campaignStatus: "active", invoice: null, rows })
          .caption,
      ).toBe("Not created yet");
      expect(
        stage("invoice-sent", {
          campaignStatus: "active",
          invoice: makeInvoice({ stripeInvoiceStatus: "draft" }),
          rows,
        }).caption,
      ).toBe("Draft in Stripe");
    });

    it("notes 21% VAT on the sent invoice caption for a Dutch brand", () => {
      const stages = deriveLifecycleStages({
        ...base,
        campaignStatus: "active",
        invoice: makeInvoice({
          stripeInvoiceStatus: "open",
          stripeInvoiceDueDate: new Date("2026-01-31T00:00:00.000Z"),
          stripeInvoiceTax: 2_100,
        }),
        rows,
      });
      expect(stages[1].caption).toBe(
        `${formatCurrency(12_000, "usd")} · incl. 21% VAT · due Jan 31, 2026`,
      );
    });

    it("names an unresolvable invoice status", () => {
      expect(
        stage("invoice-paid", {
          campaignStatus: "active",
          invoice: makeInvoice({ stripeInvoiceStatus: "uncollectible" }),
          rows,
        }).caption,
      ).toBe("Invoice uncollectible");
    });
  });
});
