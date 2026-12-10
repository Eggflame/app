import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EU_COUNTRY_CODES } from "@/config/eu-countries";
import { deriveVatTreatment } from "./vat-treatment";

const countryCode = fc.constantFrom(
  ...EU_COUNTRY_CODES,
  "GB",
  "US",
  "CH",
  "NO",
  "TR",
);
const taxIdTypes = fc.option(
  fc.array(
    fc.constantFrom(
      "nl_vat",
      "de_vat",
      "eu_vat",
      "nl_kvk",
      "nl_bsn",
      "gb_vat",
      "us_ein",
    ),
    { maxLength: 3 },
  ),
  { nil: undefined },
);
const spacing = fc.stringMatching(/^[ \t\n]{0,3}$/);

const respelled = fc
  .tuple(
    countryCode,
    fc.array(fc.boolean(), { minLength: 2, maxLength: 2 }),
    spacing,
    spacing,
  )
  .map(([code, lower, before, after]) => ({
    code,
    spelled: `${before}${[...code]
      .map((letter, i) => (lower[i] ? letter.toLowerCase() : letter))
      .join("")}${after}`,
  }));

describe("deriveVatTreatment", () => {
  it("gives a tax country the same treatment in any letter case and with any surrounding spaces", () => {
    fc.assert(
      fc.property(taxIdTypes, respelled, (types, { code, spelled }) => {
        expect(
          deriveVatTreatment({ taxIdTypes: types, taxCountry: spelled }),
        ).toBe(deriveVatTreatment({ taxIdTypes: types, taxCountry: code }));
      }),
      { numRuns: 300 },
    );
  });

  it("gives nl_vat to VAT-registered creators in the Netherlands, reverse_charge to those elsewhere in the EU, and none to everyone else", () => {
    fc.assert(
      fc.property(
        taxIdTypes,
        fc.option(respelled, { nil: undefined }),
        (types, country) => {
          const registered = (types ?? []).some((type) =>
            type.endsWith("_vat"),
          );
          const treatment = deriveVatTreatment({
            taxIdTypes: types,
            taxCountry: country?.spelled,
          });

          const inEu = country ? EU_COUNTRY_CODES.has(country.code) : false;
          const expected =
            registered && inEu
              ? country?.code === "NL"
                ? "nl_vat"
                : "reverse_charge"
              : "none";

          expect(treatment).toBe(expected);
        },
      ),
      { numRuns: 300 },
    );
  });
});
