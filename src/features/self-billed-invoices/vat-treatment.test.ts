import { describe, expect, it } from "vitest";
import { deriveVatTreatment } from "./vat-treatment";

describe("deriveVatTreatment", () => {
  it("is reverse_charge for an EU creator with a tax id", () => {
    expect(
      deriveVatTreatment({ taxId: "NL000000000B01", taxCountry: "NL" }),
    ).toBe("reverse_charge");
    expect(deriveVatTreatment({ taxId: "DE123", taxCountry: "de" })).toBe(
      "reverse_charge",
    );
  });

  it("is none for a creator with a tax id outside the EU", () => {
    expect(deriveVatTreatment({ taxId: "US-123", taxCountry: "US" })).toBe(
      "none",
    );
  });

  it("is none for an EU creator without a tax id", () => {
    expect(deriveVatTreatment({ taxId: null, taxCountry: "DE" })).toBe("none");
    expect(deriveVatTreatment({ taxId: "", taxCountry: "DE" })).toBe("none");
  });

  it("is none when both fields are nullish", () => {
    expect(deriveVatTreatment({ taxId: null, taxCountry: null })).toBe("none");
    expect(deriveVatTreatment({})).toBe("none");
  });
});
