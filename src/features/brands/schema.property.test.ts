import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/config/countries";
import { countryTaxIdMap, resolveTaxIdType } from "@/config/tax-id-types";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import {
  adminBillingInfoSchema,
  brandBillingInfoSchema,
  createBrandSchema,
} from "@/features/brands/schema";

const RUNS = { numRuns: 200 };

const country = fc.constantFrom(...COUNTRIES.map((option) => option.code));
const taxIdType = fc.constantFrom(
  ...new Set([...countryTaxIdMap.values()].flat()),
);
const padding = fc.constantFrom("", " ", "  ", "\t", "\n");
const taxId = fc.oneof(
  padding,
  fc
    .tuple(padding, fc.stringMatching(/^[A-Z0-9]{1,14}$/), padding)
    .map(([before, value, after]) => `${before}${value}${after}`),
);

const UNSUPPORTED = "Tax IDs are not supported for this country";
const EU_REQUIRED = "Tax ID is required for EU brands";

function brandInput(countryCode: string, id: string, type: string) {
  return {
    organizationId: "org_1",
    name: "Sample brand",
    ownerEmail: "owner@example.test",
    ownerName: "Sample owner",
    billingEmail: "billing@example.test",
    currency: "EUR",
    billingAddress: {
      line1: "1 Sample street",
      city: "Sample city",
      postalCode: "1000",
      country: countryCode,
    },
    taxId: id,
    taxIdType: type,
    paymentTerms: 30,
  };
}

function taxIdMessages(
  schema:
    | typeof createBrandSchema
    | typeof brandBillingInfoSchema
    | typeof adminBillingInfoSchema,
  input: ReturnType<typeof brandInput>,
) {
  const issues = schema.safeParse(input).error?.issues ?? [];
  return issues
    .map((issue) => {
      const path = issue.path.join(".");
      return path === "taxId" ? issue.message : `${path}: ${issue.message}`;
    })
    .sort();
}

describe("tax id type per country", () => {
  it("resolves to the chosen type, else to the country's first Stripe type", () => {
    fc.assert(
      fc.property(
        fc.oneof(country, fc.stringMatching(/^[A-Z]{2}$/)),
        fc.option(fc.oneof(fc.constant(""), taxIdType), { nil: undefined }),
        (code, chosen) => {
          expect(resolveTaxIdType(code, chosen)).toBe(
            chosen || countryTaxIdMap.get(code)?.[0],
          );
        },
      ),
      RUNS,
    );
  });

  it("refuses a tax id exactly when the country has no Stripe type, and requires one exactly in the EU", () => {
    fc.assert(
      fc.property(
        country,
        taxId,
        fc.oneof(fc.constant(""), taxIdType),
        (code, id, type) => {
          const input = brandInput(code, id, type);
          const filled = id.trim() !== "";
          const expected = [
            ...(filled && !countryTaxIdMap.has(code) ? [UNSUPPORTED] : []),
          ];

          expect(taxIdMessages(createBrandSchema, input)).toEqual(expected);
          for (const schema of [
            brandBillingInfoSchema,
            adminBillingInfoSchema,
          ]) {
            expect(taxIdMessages(schema, input)).toEqual(
              [
                ...expected,
                ...(!filled && isEuTaxCountry(code) ? [EU_REQUIRED] : []),
              ].sort(),
            );
          }
        },
      ),
      RUNS,
    );
  });

  it("judges a tax id after a country change as if it were typed in the new country", () => {
    fc.assert(
      fc.property(country, country, taxId, (from, to, id) => {
        const staleType = countryTaxIdMap.get(from)?.[0] ?? "";
        for (const schema of [
          createBrandSchema,
          brandBillingInfoSchema,
          adminBillingInfoSchema,
        ]) {
          expect(taxIdMessages(schema, brandInput(to, id, staleType))).toEqual(
            taxIdMessages(schema, brandInput(to, id, "")),
          );
        }
      }),
      RUNS,
    );
  });
});
