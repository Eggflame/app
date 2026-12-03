import { describe, expect, it } from "vitest";
import {
  brandReverseChargeFooter,
  deriveBrandVatTreatment,
  hasValidEuVatId,
} from "./vat-treatment";

describe("deriveBrandVatTreatment", () => {
  it("treats a Dutch billing address as nl_vat", () => {
    expect(deriveBrandVatTreatment({ billingAddress: { country: "NL" } })).toBe(
      "nl_vat",
    );
  });

  it("upper-cases the country code", () => {
    expect(deriveBrandVatTreatment({ billingAddress: { country: "nl" } })).toBe(
      "nl_vat",
    );
  });

  it("treats another EU member state as reverse_charge", () => {
    expect(deriveBrandVatTreatment({ billingAddress: { country: "DE" } })).toBe(
      "reverse_charge",
    );
    expect(
      deriveBrandVatTreatment({ billingAddress: { country: " de " } }),
    ).toBe("reverse_charge");
  });

  it("treats a non-EU country as none", () => {
    expect(deriveBrandVatTreatment({ billingAddress: { country: "US" } })).toBe(
      "none",
    );
  });

  it("treats a missing billing address as none", () => {
    expect(deriveBrandVatTreatment({ billingAddress: null })).toBe("none");
    expect(deriveBrandVatTreatment({})).toBe("none");
  });
});

describe("hasValidEuVatId", () => {
  it("accepts a country prefix followed by alphanumerics", () => {
    expect(hasValidEuVatId("DE123456789")).toBe(true);
    expect(hasValidEuVatId(" fr 12 345678901 ")).toBe(true);
    expect(hasValidEuVatId("NL123456789B01")).toBe(true);
  });

  it("rejects a missing, blank or malformed id", () => {
    expect(hasValidEuVatId(null)).toBe(false);
    expect(hasValidEuVatId("   ")).toBe(false);
    expect(hasValidEuVatId("123456789")).toBe(false);
    expect(hasValidEuVatId("DE")).toBe(false);
    expect(hasValidEuVatId("DE12-34!")).toBe(false);
  });
});

describe("brandReverseChargeFooter", () => {
  it("names the reverse charge in English and Dutch and carries the VAT id", () => {
    expect(brandReverseChargeFooter(" de123456789 ")).toBe(
      "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient. Customer VAT ID: DE123456789",
    );
  });
});
