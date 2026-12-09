import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { estimateInCreatorCurrency } from "./fx-estimate";

describe("estimateInCreatorCurrency", () => {
  describe("matching currencies suppress the estimate", () => {
    it.each([
      ["EUR", "EUR"],
      ["eur", "EUR"],
      ["EUR", "eur"],
      ["eUr", "EuR"],
      ["usd", "USD"],
    ])(
      "returns null when campaign %s and creator %s are the same currency",
      (campaignCurrency, creatorCurrency) => {
        expect(
          estimateInCreatorCurrency(
            asCents(10_000),
            campaignCurrency,
            creatorCurrency,
            1.08,
          ),
        ).toBeNull();
      },
    );

    it("returns null on a currency match even when the rate is absent", () => {
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "eur", null),
      ).toBeNull();
    });
  });

  describe("missing rate suppresses the estimate", () => {
    it("returns null for a null rate", () => {
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "USD", null),
      ).toBeNull();
    });
  });

  describe("conversion math", () => {
    it("multiplies minor units by the rate and rounds", () => {
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "USD", 1.08),
      ).toBe(10_800);
      expect(
        estimateInCreatorCurrency(asCents(1_234), "EUR", "GBP", 0.8607),
      ).toBe(1_062);
    });

    it("rounds exact midpoints toward +Infinity", () => {
      expect(
        estimateInCreatorCurrency(asCents(1_000), "EUR", "USD", 1.0825),
      ).toBe(1_083);
      expect(estimateInCreatorCurrency(asCents(1), "EUR", "USD", 0.5)).toBe(1);
      expect(estimateInCreatorCurrency(asCents(1), "EUR", "USD", 1.5)).toBe(2);
    });

    it("returns 0 (not null) for a rate of exactly 0", () => {
      expect(estimateInCreatorCurrency(asCents(10_000), "EUR", "USD", 0)).toBe(
        0,
      );
    });

    it("handles negative amounts, rounding midpoints toward zero", () => {
      expect(
        estimateInCreatorCurrency(asCents(-10_000), "EUR", "USD", 1.08),
      ).toBe(-10_800);
      expect(
        estimateInCreatorCurrency(asCents(-1_000), "EUR", "USD", 1.0825),
      ).toBe(-1_082);
      expect(estimateInCreatorCurrency(asCents(-1), "EUR", "USD", 0.5)).toBe(
        -0,
      );
    });

    it("handles rates below 1 and far above 1", () => {
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "JPY", 162.4133),
      ).toBe(1_624_133);
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "USD", 0.000123),
      ).toBe(1);
      expect(
        estimateInCreatorCurrency(asCents(10_000), "EUR", "USD", 0.0000123),
      ).toBe(0);
    });
  });
});
