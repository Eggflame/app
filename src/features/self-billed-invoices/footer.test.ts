import { describe, expect, it } from "vitest";
import { selfBilledInvoiceFooter } from "./footer";

const SELF_BILLING =
  "Self-billing. Invoice issued by the customer on behalf of the supplier.";

describe("selfBilledInvoiceFooter", () => {
  it("adds the reverse charge statement for reverse_charge", () => {
    expect(selfBilledInvoiceFooter("reverse_charge")).toBe(
      `${SELF_BILLING} VAT reverse charge: VAT to be accounted for by the recipient.`,
    );
  });

  it("starts every footer with the self-billing statement", () => {
    for (const treatment of [
      "nl_vat",
      "nl_vat_inclusive",
      "reverse_charge",
      "none",
    ] as const) {
      expect(selfBilledInvoiceFooter(treatment).startsWith(SELF_BILLING)).toBe(
        true,
      );
    }
  });

  it("is only the self-billing statement for nl_vat", () => {
    expect(selfBilledInvoiceFooter("nl_vat")).toBe(SELF_BILLING);
  });

  it("is only the self-billing statement for nl_vat_inclusive", () => {
    expect(selfBilledInvoiceFooter("nl_vat_inclusive")).toBe(SELF_BILLING);
  });

  it("is only the self-billing statement for none", () => {
    expect(selfBilledInvoiceFooter("none")).toBe(SELF_BILLING);
  });
});
