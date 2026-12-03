import { describe, expect, it } from "vitest";
import { deriveVatTreatment } from "./vat-treatment";

describe("deriveVatTreatment", () => {
  it.each(["NL", "nl", " nl ", "Nl\n"])(
    "treats the Dutch country code %j as nl_vat",
    (taxCountry) => {
      expect(deriveVatTreatment({ taxIdTypes: ["nl_vat"], taxCountry })).toBe(
        "nl_vat",
      );
    },
  );

  it("is nl_vat for a Dutch business with a VAT registration", () => {
    expect(
      deriveVatTreatment({
        taxIdTypes: ["nl_kvk", "nl_vat"],
        taxCountry: "NL",
      }),
    ).toBe("nl_vat");
  });

  it("is reverse_charge for a non-Dutch EU business with a VAT registration", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["de_vat"], taxCountry: "DE" }),
    ).toBe("reverse_charge");
  });

  it("is none for a Dutch business without a VAT registration", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["nl_kvk"], taxCountry: "NL" }),
    ).toBe("none");
  });

  it("is none for a Dutch individual", () => {
    expect(
      deriveVatTreatment({ taxIdTypes: ["nl_bsn"], taxCountry: "NL" }),
    ).toBe("none");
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

  it("never yields nl_vat_inclusive", () => {
    const inputs = [
      { taxIdTypes: ["nl_kvk", "nl_vat"], taxCountry: "NL" },
      { taxIdTypes: ["de_vat"], taxCountry: "DE" },
      { taxIdTypes: ["us_ein"], taxCountry: "US" },
      { taxIdTypes: [], taxCountry: null },
      {},
    ];
    for (const input of inputs) {
      expect(deriveVatTreatment(input)).not.toBe("nl_vat_inclusive");
    }
  });
});
