import { notFound } from "next/navigation";
import { getOrganizationApiKeys } from "@/features/api-keys/db";
import { BrandSettingsView } from "@/features/brand-app/components/brand-settings-view";
import { getBrandBillingSettings } from "@/features/brand-app/db";
import { getOrganizationTeamMembers } from "@/features/team/db";
import { toTeamMemberRows } from "@/features/team/members";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandSettingsPage() {
  const { user, brand } = await requireBrand();
  const [settings, memberSources, apiKeys, locale] = await Promise.all([
    getBrandBillingSettings(brand.organizationId),
    getOrganizationTeamMembers(brand.organizationId),
    getOrganizationApiKeys(brand.organizationId),
    getLocale(),
  ]);

  if (!settings) notFound();

  const members = toTeamMemberRows(memberSources, user.id);

  return (
    <BrandSettingsView
      brandName={brand.name}
      userName={user.name}
      billingEmail={settings.billingEmail}
      billingAddress={settings.billingAddress}
      taxId={settings.taxId}
      taxIdType={settings.taxIdType}
      invoiceRecipients={settings.invoiceRecipients}
      paymentTerms={settings.paymentTerms}
      currency={settings.currency}
      members={members}
      apiKeys={apiKeys}
      locale={locale}
    />
  );
}
