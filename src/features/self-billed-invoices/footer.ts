import type { VatTreatment } from "./vat-treatment";

const SELF_BILLING_STATEMENT =
  "Self-billing. Invoice issued by the customer on behalf of the supplier.";

const REVERSE_CHARGE_STATEMENT =
  "VAT reverse charge: VAT to be accounted for by the recipient.";

const FOOTERS: Record<VatTreatment, string> = {
  nl_vat: SELF_BILLING_STATEMENT,
  nl_vat_inclusive: SELF_BILLING_STATEMENT,
  reverse_charge: `${SELF_BILLING_STATEMENT} ${REVERSE_CHARGE_STATEMENT}`,
  none: SELF_BILLING_STATEMENT,
};

export function selfBilledInvoiceFooter(vatTreatment: VatTreatment): string {
  return FOOTERS[vatTreatment];
}
