import { describe, expect, it } from "vitest";
import { stripeDashboardUrl } from "@/config/stripe";
import { buildQueue, getGreeting } from "./queue";

const BALANCE_URL = stripeDashboardUrl(
  "/balance/overview?currency=usd&action=currency-conversion",
);

const baseQueueInput = {
  unpaidCount: 0,
  unpaidTotal: 0,
  invoiceCurrency: "EUR",
  pendingPayoutCount: 0,
  pendingPayoutTotal: 0,
  payoutCurrency: "EUR",
  payoutOtherCurrencies: 0,
  usdResidualCents: 0,
};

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

  it("handles the midnight rollover in a far-ahead zone", () => {
    const instant = new Date("2026-07-28T06:30:00Z");
    expect(getGreeting(instant, "UTC")).toBe("Good morning");
    expect(getGreeting(instant, "Pacific/Auckland")).toBe("Good evening");
  });
});

describe("buildQueue", () => {
  it("always returns the three rows in a stable order", () => {
    const rows = buildQueue(baseQueueInput);
    expect(rows.map((r) => r.key)).toEqual([
      "invoices",
      "payouts",
      "usd-residual",
    ]);
  });

  it("shows a muted, unlinked invoices row when nothing is unpaid", () => {
    const [invoices] = buildQueue(baseQueueInput);
    expect(invoices?.title).toBe("No unpaid invoices");
    expect(invoices?.meta).toBe("All invoices are settled.");
    expect(invoices?.href).toBeNull();
    expect(invoices?.tone).toBe("muted");
  });

  it("warns with the outstanding total when invoices are unpaid", () => {
    const [invoices] = buildQueue({
      ...baseQueueInput,
      unpaidCount: 3,
      unpaidTotal: 120_000,
    });
    expect(invoices?.title).toMatch(/1,200\.00 outstanding$/);
    expect(invoices?.meta).toBe("Across 3 unpaid invoices");
    expect(invoices?.href).toBe("/admin/invoices?status=draft,open");
    expect(invoices?.tone).toBe("warning");
  });

  it("uses the singular invoice noun for a count of one", () => {
    const [invoices] = buildQueue({
      ...baseQueueInput,
      unpaidCount: 1,
      unpaidTotal: 5_000,
    });
    expect(invoices?.meta).toBe("Across 1 unpaid invoice");
  });

  it("shows a muted, unlinked payouts row when nothing is pending", () => {
    const [, payouts] = buildQueue(baseQueueInput);
    expect(payouts?.title).toBe("No payouts pending release");
    expect(payouts?.meta).toBe("Creators are up to date.");
    expect(payouts?.href).toBeNull();
    expect(payouts?.tone).toBe("muted");
  });

  it("links to pending payouts with the releasable total", () => {
    const [, payouts] = buildQueue({
      ...baseQueueInput,
      pendingPayoutCount: 4,
      pendingPayoutTotal: 90_000,
      payoutCurrency: "USD",
    });
    expect(payouts?.title).toMatch(/900\.00 ready to release$/);
    expect(payouts?.meta).toBe("Across 4 pending payouts");
    expect(payouts?.href).toBe("/admin/payouts?payoutStatus=pending");
    expect(payouts?.tone).toBe("info");
  });

  it("uses the singular payout noun for a count of one", () => {
    const [, payouts] = buildQueue({
      ...baseQueueInput,
      pendingPayoutCount: 1,
      pendingPayoutTotal: 10_000,
    });
    expect(payouts?.meta).toBe("Across 1 pending payout");
  });

  it("appends a singular 'currency' suffix for one other currency", () => {
    const [, payouts] = buildQueue({
      ...baseQueueInput,
      pendingPayoutCount: 2,
      pendingPayoutTotal: 10_000,
      payoutOtherCurrencies: 1,
    });
    expect(payouts?.meta).toBe("Across 2 pending payouts (+1 other currency)");
  });

  it("appends a plural 'currencies' suffix for more than one", () => {
    const [, payouts] = buildQueue({
      ...baseQueueInput,
      pendingPayoutCount: 1,
      pendingPayoutTotal: 10_000,
      payoutOtherCurrencies: 3,
    });
    expect(payouts?.meta).toBe("Across 1 pending payout (+3 other currencies)");
  });

  it("shows an empty, unlinked USD residual row at zero", () => {
    const usd = buildQueue(baseQueueInput)[2];
    expect(usd?.title).toBe("USD balance is empty");
    expect(usd?.meta).toBe("No residual to convert.");
    expect(usd?.href).toBeNull();
    expect(usd?.tone).toBe("muted");
  });

  it("stays below the convert threshold one cent under 200_000", () => {
    const usd = buildQueue({ ...baseQueueInput, usdResidualCents: 199_999 })[2];
    expect(usd?.meta).toBe("Below the convert threshold.");
    expect(usd?.tone).toBe("muted");
    expect(usd?.href).toBe(BALANCE_URL);
  });

  it("crosses the convert threshold at exactly 200_000 cents", () => {
    const usd = buildQueue({ ...baseQueueInput, usdResidualCents: 200_000 })[2];
    expect(usd?.meta).toBe("Above the convert threshold.");
    expect(usd?.tone).toBe("info");
    expect(usd?.title).toMatch(/^USD balance: /);
    expect(usd?.href).toBe(BALANCE_URL);
  });

  it("stays above the threshold well past it", () => {
    const usd = buildQueue({ ...baseQueueInput, usdResidualCents: 500_000 })[2];
    expect(usd?.meta).toBe("Above the convert threshold.");
    expect(usd?.tone).toBe("info");
  });

  it("links a non-zero residual to the Stripe balance conversion page", () => {
    const usd = buildQueue({ ...baseQueueInput, usdResidualCents: 1 })[2];
    expect(usd?.href).toContain("balance/overview");
    expect(usd?.href).toContain("action=currency-conversion");
  });
});
