import { describe, expect, it } from "vitest";
import {
  PAYOUT_CURRENCY_DEFAULT,
  snapshotPayoutCurrency,
} from "./currency-snapshot";

describe("snapshotPayoutCurrency", () => {
  it("snapshots the campaign currency, normalised to uppercase", () => {
    expect(snapshotPayoutCurrency({ currency: "usd" })).toBe("USD");
    expect(snapshotPayoutCurrency({ currency: "EUR" })).toBe("EUR");
    expect(snapshotPayoutCurrency({ currency: " gbp " })).toBe("GBP");
  });

  it("defaults to EUR when the campaign or currency is missing", () => {
    expect(snapshotPayoutCurrency(null)).toBe(PAYOUT_CURRENCY_DEFAULT);
    expect(snapshotPayoutCurrency(undefined)).toBe(PAYOUT_CURRENCY_DEFAULT);
    expect(snapshotPayoutCurrency({ currency: undefined })).toBe(
      PAYOUT_CURRENCY_DEFAULT,
    );
    expect(snapshotPayoutCurrency({ currency: "" })).toBe(
      PAYOUT_CURRENCY_DEFAULT,
    );
  });

  it("is a pure function — calling it does not mutate the input", () => {
    const input = { currency: "usd" };
    snapshotPayoutCurrency(input);
    expect(input.currency).toBe("usd");
  });
});
