import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  VAT_TREATMENTS,
  type VatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";
import { asCents, MAX_AMOUNT_CENTS } from "@/lib/money";
import {
  campaignInvoiceTotals,
  grossCents,
  NL_VAT_RATE_PERCENT,
  vatCents,
} from "./invoice-totals";

const netCents = fc.integer({ min: 0, max: MAX_AMOUNT_CENTS });
const treatment = fc.constantFrom<VatTreatment>(...VAT_TREATMENTS);
const lines = fc.array(
  fc.record({
    amountCents: fc.integer({ min: 0, max: 5_000_000 }).map((n) => asCents(n)),
    vatTreatment: treatment,
  }),
  { maxLength: 12 },
);
const feeCents = fc.integer({ min: 0, max: 2_000_000 }).map((n) => asCents(n));

function nlVatHalfUp(net: number): number {
  const scaled = BigInt(net) * BigInt(NL_VAT_RATE_PERCENT);
  return Number((scaled * BigInt(2) + BigInt(100)) / BigInt(200));
}

describe("creator VAT", () => {
  it("is 21% of the net rounded half up to the cent for nl_vat, and nothing for any other treatment", () => {
    fc.assert(
      fc.property(netCents, treatment, (net, vatTreatment) => {
        expect(vatCents(asCents(net), vatTreatment)).toBe(
          vatTreatment === "nl_vat" ? nlVatHalfUp(net) : 0,
        );
      }),
      { numRuns: 300 },
    );
  });

  it("makes the gross exactly the net plus the VAT", () => {
    fc.assert(
      fc.property(netCents, treatment, (net, vatTreatment) => {
        expect(grossCents(asCents(net), vatTreatment)).toBe(
          net + vatCents(asCents(net), vatTreatment),
        );
      }),
      { numRuns: 300 },
    );
  });
});

describe("brand invoice totals", () => {
  it("is the line amounts plus the platform fee, whatever VAT treatment each creator has", () => {
    fc.assert(
      fc.property(
        lines,
        feeCents,
        fc.array(treatment, { minLength: 12, maxLength: 12 }),
        (invoiceLines, fee, otherTreatments) => {
          const subtotal = invoiceLines.reduce(
            (sum, line) => sum + line.amountCents,
            0,
          );
          const expected = {
            subtotal,
            platformFee: fee,
            total: subtotal + fee,
          };
          const retreated = invoiceLines.map((line, i) => ({
            ...line,
            vatTreatment: otherTreatments[i],
          }));

          expect(
            campaignInvoiceTotals({
              lines: invoiceLines,
              platformFeeAmount: fee,
            }),
          ).toEqual(expected);
          expect(
            campaignInvoiceTotals({ lines: retreated, platformFeeAmount: fee }),
          ).toEqual(expected);
        },
      ),
      { numRuns: 300 },
    );
  });
});
