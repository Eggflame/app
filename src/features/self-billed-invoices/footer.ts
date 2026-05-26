import { isEuCountry } from "@/config/eu-countries";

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
    return "Self-billing. Invoice issued by the customer on behalf of the supplier. VAT reverse charge: VAT to be accounted for by the recipient (Article 196 of Council Directive 2006/112/EC).";
  }
  return "Outside scope of EU VAT.";
}
