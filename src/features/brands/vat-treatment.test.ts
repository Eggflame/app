import { describe, expect, it } from "vitest";
import { deriveBrandVatTreatment } from "./vat-treatment";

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

  it("treats any other country as none", () => {
    expect(deriveBrandVatTreatment({ billingAddress: { country: "DE" } })).toBe(
      "none",
    );
    expect(deriveBrandVatTreatment({ billingAddress: { country: "US" } })).toBe(
      "none",
    );
  });

  it("treats a missing billing address as none", () => {
    expect(deriveBrandVatTreatment({ billingAddress: null })).toBe("none");
    expect(deriveBrandVatTreatment({})).toBe("none");
  });
});
