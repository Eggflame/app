import { describe, expect, it } from "vitest";
import { deriveVatTreatment } from "./vat-treatment";

describe("deriveVatTreatment", () => {
  it("is reverse_charge for a non-Dutch EU business with a VAT registration", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["de_vat"], taxCountry: "DE" }),
    ).toBe("reverse_charge");
  });

  it("is none for a non-EU business with a VAT-like registration", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["gb_vat"], taxCountry: "GB" }),
    ).toBe("none");
    expect(
      deriveVatTreatment({ taxIdTypes: ["us_ein"], taxCountry: "US" }),
    ).toBe("none");
  });

  it("is none for an EU creator with no id numbers", () => {
    expect(deriveVatTreatment({ taxIdTypes: [], taxCountry: "DE" })).toBe(
      "none",
    );
  });

  it("is none when the tax country is missing", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["de_vat"], taxCountry: null }),
    ).toBe("none");
  });
});
