import { describe, expect, it } from "vitest";
import { deriveBrandVatTreatment } from "./vat-treatment";

describe("deriveBrandVatTreatment", () => {
  it("treats a Dutch billing address as nl_vat", () => {
    expect(
      deriveBrandVatTreatment({
        billingAddress: {
          line1: "Damrak 1",
          city: "Amsterdam",
          postalCode: "1012 LG",
          country: "NL",
        },
      }),
    ).toBe("nl_vat");
  });

  it("upper-cases the country code", () => {
    expect(
      deriveBrandVatTreatment({
        billingAddress: {
          line1: "Damrak 1",
          city: "Amsterdam",
          postalCode: "1012 LG",
          country: "nl",
        },
      }),
    ).toBe("nl_vat");
  });

  it("treats any other country as none", () => {
    expect(
      deriveBrandVatTreatment({
        billingAddress: {
          line1: "Unter den Linden 1",
          city: "Berlin",
          postalCode: "10117",
          country: "DE",
        },
      }),
    ).toBe("none");
    expect(
      deriveBrandVatTreatment({
        billingAddress: {
          line1: "1 Infinite Loop",
          city: "Cupertino",
          postalCode: "95014",
          country: "US",
        },
      }),
    ).toBe("none");
  });

  it("treats a missing billing address as none", () => {
    expect(deriveBrandVatTreatment({ billingAddress: null })).toBe("none");
    expect(deriveBrandVatTreatment({})).toBe("none");
  });
});
