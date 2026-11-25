import { notFound } from "next/navigation";
import { BrandSettingsView } from "@/features/brand-app/components/brand-settings-view";
import {
  getBrandBillingSettings,
  getBrandTeamMembers,
} from "@/features/brand-app/db";
import { toBrandTeamRows } from "@/features/brand-app/settings";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandSettingsPage() {
  const { user, brand } = await requireBrand();
  const [settings, memberSources, locale] = await Promise.all([
    getBrandBillingSettings(brand.organizationId),
    getBrandTeamMembers(brand.organizationId),
    getLocale(),
  ]);

  if (!settings) notFound();

  const members = toBrandTeamRows(memberSources, user.id);

  return (
    <BrandSettingsView
      brandName={brand.name}
      userName={user.name}
      billingEmail={settings.billingEmail}
      billingAddress={settings.billingAddress}
      taxId={settings.taxId}
      taxIdType={settings.taxIdType}
      paymentTerms={settings.paymentTerms}
      currency={settings.currency}
      members={members}
      locale={locale}
    />
  );
}
