import { describe, expect, it } from "vitest";
import { selfBilledInvoiceFooter } from "./footer";

const REVERSE_CHARGE =
  "Self-billing. Invoice issued by the customer on behalf of the supplier. VAT reverse charge: VAT to be accounted for by the recipient.";
const OUT_OF_SCOPE = "Outside scope of EU VAT.";

describe("selfBilledInvoiceFooter", () => {
  it("returns reverse-charge text for EU VAT-registered businesses", () => {
    expect(
      selfBilledInvoiceFooter({ taxId: "NL000000000B01", taxCountry: "NL" }),
    ).toBe(REVERSE_CHARGE);
  });

  it("returns out-of-scope text when the creator has a taxId but is outside the EU", () => {
    expect(
      selfBilledInvoiceFooter({ taxId: "US-123456789", taxCountry: "US" }),
    ).toBe(OUT_OF_SCOPE);
  });

  it("returns out-of-scope text when the creator is in the EU but has no taxId (not a registered business)", () => {
    expect(selfBilledInvoiceFooter({ taxId: null, taxCountry: "DE" })).toBe(
      OUT_OF_SCOPE,
    );
  });

  it("returns out-of-scope text when both fields are nullish", () => {
    expect(selfBilledInvoiceFooter({ taxId: null, taxCountry: null })).toBe(
      OUT_OF_SCOPE,
    );
    expect(selfBilledInvoiceFooter({})).toBe(OUT_OF_SCOPE);
  });

  it("treats an empty-string taxId as no taxId", () => {
    expect(selfBilledInvoiceFooter({ taxId: "", taxCountry: "DE" })).toBe(
      OUT_OF_SCOPE,
    );
  });
});
