import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { buildQueue, getGreeting, type QueueRow } from "./queue";

const baseQueueInput = {
  unpaidCount: 0,
  unpaidTotal: asCents(0),
  invoiceCurrency: "EUR",
  invoiceOtherCurrencies: 0,
  pendingPayoutCount: 0,
  pendingPayoutTotal: asCents(0),
  payoutCurrency: "EUR",
  payoutOtherCurrencies: 0,
  payoutAvailableBalanceCents: null,
};

function row(
  key: string,
  overrides: Partial<Parameters<typeof buildQueue>[0]> = {},
): QueueRow {
  const found = buildQueue({ ...baseQueueInput, ...overrides }).find(
    (r) => r.key === key,
  );
  if (!found) throw new Error(`no queue row with key "${key}"`);
  return found;
}

describe("getGreeting", () => {
  it("says good morning before noon", () => {
    expect(getGreeting(new Date("2026-07-28T00:00:00Z"), "UTC")).toBe(
      "Good morning",
    );
    expect(getGreeting(new Date("2026-07-28T11:59:59Z"), "UTC")).toBe(
      "Good morning",
    );
  });

  it("flips to afternoon at 12:00", () => {
    expect(getGreeting(new Date("2026-07-28T12:00:00Z"), "UTC")).toBe(
      "Good afternoon",
    );
    expect(getGreeting(new Date("2026-07-28T17:59:59Z"), "UTC")).toBe(
      "Good afternoon",
    );
  });

  it("flips to evening at 18:00", () => {
    expect(getGreeting(new Date("2026-07-28T18:00:00Z"), "UTC")).toBe(
      "Good evening",
    );
    expect(getGreeting(new Date("2026-07-28T23:59:59Z"), "UTC")).toBe(
      "Good evening",
    );
  });

  it("reads the same instant differently per time zone", () => {
    const instant = new Date("2026-07-28T00:30:00Z");
    expect(getGreeting(instant, "UTC")).toBe("Good morning");
    expect(getGreeting(instant, "Pacific/Auckland")).toBe("Good afternoon");
  });
});

describe("buildQueue", () => {
  it("shows a muted, unlinked invoices row when nothing is unpaid", () => {
    const invoices = row("invoices");
    expect(invoices.title).toBe("No unpaid invoices");
    expect(invoices.meta).toBe("All invoices are settled.");
    expect(invoices.href).toBeNull();
    expect(invoices.tone).toBe("muted");
  });

  it("warns with the outstanding total when invoices are unpaid", () => {
    const invoices = row("invoices", {
      unpaidCount: 3,
      unpaidTotal: asCents(120_000),
    });
    expect(invoices.title).toMatch(/1,200\.00 outstanding$/);
    expect(invoices.meta).toBe("Across 3 unpaid invoices");
    expect(invoices.href).toBe("/admin/invoices?status=draft,open");
    expect(invoices.tone).toBe("warning");
  });

  it("names the other currencies instead of adding them into the total", () => {
    const invoices = row("invoices", {
      unpaidCount: 3,
      unpaidTotal: asCents(120_000),
      invoiceCurrency: "USD",
      invoiceOtherCurrencies: 1,
    });
    expect(invoices.title).toBe("$1,200.00 outstanding");
    expect(invoices.meta).toBe("Across 3 unpaid invoices (+1 other currency)");
  });

  it("shows a muted, unlinked payouts row when nothing is pending", () => {
    const payouts = row("payouts");
    expect(payouts.title).toBe("No payouts pending release");
    expect(payouts.meta).toBe("Creators are up to date.");
    expect(payouts.href).toBeNull();
    expect(payouts.tone).toBe("muted");
  });

  it("the dashboard link opens only Pending payouts, so the count matches the list", () => {
    const payouts = row("payouts", {
      pendingPayoutCount: 4,
      pendingPayoutTotal: asCents(90_000),
      payoutCurrency: "USD",
    });
    expect(payouts.title).toMatch(/900\.00 ready to release$/);
    expect(payouts.meta).toBe("Across 4 pending payouts");
    expect(payouts.href).toBe("/admin/payouts?payoutStatus=pending");
    expect(payouts.tone).toBe("neutral");
  });

  it("shows no shortfall line when the balance covers the total", () => {
    const payouts = row("payouts", {
      pendingPayoutCount: 2,
      pendingPayoutTotal: asCents(10_000),
      payoutAvailableBalanceCents: asCents(10_000),
    });
    expect(payouts.meta).toBe("Across 2 pending payouts");
    expect(payouts.href).toBe("/admin/payouts?payoutStatus=pending");
    expect(payouts.tone).toBe("neutral");
  });

  it("warns with the shortfall but still links to the payouts list when short", () => {
    const payouts = row("payouts", {
      pendingPayoutCount: 2,
      pendingPayoutTotal: asCents(10_000),
      payoutCurrency: "USD",
      payoutAvailableBalanceCents: asCents(4_000),
    });
    expect(payouts.meta).toBe(
      "Across 2 pending payouts. Stripe balance is $40.00, $60.00 short.",
    );
    expect(payouts.href).toBe("/admin/payouts?payoutStatus=pending");
    expect(payouts.tone).toBe("warning");
  });
});
