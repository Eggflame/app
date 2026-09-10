import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";
import {
  balanceShortfallParts,
  balanceShortfallText,
  computeBalanceShortfall,
} from "./balance-shortfall";

describe("computeBalanceShortfall", () => {
  it("returns null when the available balance covers the amount needed", () => {
    expect(
      computeBalanceShortfall({
        availableCents: 10_000,
        neededCents: 10_000,
        currency: "usd",
      }),
    ).toBeNull();
  });

  it("returns null when nothing is needed", () => {
    expect(
      computeBalanceShortfall({
        availableCents: 0,
        neededCents: 0,
        currency: "usd",
      }),
    ).toBeNull();
  });

  it("returns the shortfall when the balance falls short", () => {
    expect(
      computeBalanceShortfall({
        availableCents: 4_000,
        neededCents: 10_000,
        currency: "usd",
      }),
    ).toEqual({
      availableCents: 4_000,
      shortfallCents: 6_000,
      currency: "usd",
    });
  });
});

describe("balanceShortfallParts", () => {
  const shortfall = {
    availableCents: 4_000,
    shortfallCents: 6_000,
    currency: "usd",
  };

  it("includes the funds-available date when known", () => {
    const fundsAvailableAt = new Date("2026-10-01T00:00:00.000Z");
    const parts = balanceShortfallParts(shortfall, fundsAvailableAt);
    expect(parts.prefix).toBe("Stripe balance is $40.00, $60.00 short. ");
    expect(parts.linkLabel).toBe("Top up in Stripe");
    expect(parts.suffix).toBe(
      `, or wait for this invoice's funds on ${formatDate(fundsAvailableAt)}.`,
    );
  });

  it("omits the date clause when the invoice has none", () => {
    const parts = balanceShortfallParts(shortfall, null);
    expect(parts.suffix).toBe(".");
  });
});

describe("balanceShortfallText", () => {
  it("joins the parts into one sentence", () => {
    const shortfall = {
      availableCents: 4_000,
      shortfallCents: 6_000,
      currency: "usd",
    };
    expect(balanceShortfallText(shortfall, null)).toBe(
      "Stripe balance is $40.00, $60.00 short. Top up in Stripe.",
    );
  });
});
