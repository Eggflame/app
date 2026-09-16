import { isEuCountry } from "@/config/eu-countries";

export const SELF_BILLING_STATEMENT =
  "Self-billing. Invoice issued by the customer on behalf of the supplier.";

const REVERSE_CHARGE_STATEMENT =
  "VAT reverse charge: VAT to be accounted for by the recipient (Article 196 of Council Directive 2006/112/EC).";

/**
 * Footer text for self-billed invoices. EU VAT-registered businesses get the
 * reverse-charge statement required by EU VAT Directive art. 224; everyone else gets "Outside scope of EU VAT".
 */
export function selfBilledInvoiceFooter({
  taxId,
  taxCountry,
}: {
  taxId?: string | null;
  taxCountry?: string | null;
}): string {
  const isEuVatRegisteredBusiness = Boolean(taxId) && isEuCountry(taxCountry);
  if (isEuVatRegisteredBusiness) {
    return `${SELF_BILLING_STATEMENT} ${REVERSE_CHARGE_STATEMENT}`;
  }
  return "Outside scope of EU VAT.";
}
