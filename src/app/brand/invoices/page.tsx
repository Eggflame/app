import { BrandInvoicesView } from "@/features/brand-app/components/brand-invoices-view";
import {
  getBrandBillingSettings,
  getBrandInvoices,
} from "@/features/brand-app/db";
import {
  summarizeUnpaidInvoices,
  toBrandInvoiceRows,
} from "@/features/brand-app/invoices";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandInvoicesPage() {
  const { brand } = await requireBrand();
  const [invoiceSources, settings, locale] = await Promise.all([
    getBrandInvoices(brand.organizationId),
    getBrandBillingSettings(brand.organizationId),
    getLocale(),
  ]);

  const rows = toBrandInvoiceRows(invoiceSources, new Date());
  const unpaidTotals = summarizeUnpaidInvoices(rows);

  return (
    <BrandInvoicesView
      rows={rows}
      unpaidTotals={unpaidTotals}
      defaultCurrency={settings?.currency ?? "EUR"}
      locale={locale}
    />
  );
}
