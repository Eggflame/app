import { notFound } from "next/navigation";
import { BrandSettingsView } from "@/features/brand-app/components/brand-settings-view";
import { getBrandBillingSettings } from "@/features/brand-app/db";
import { getOrganizationTeamMembers } from "@/features/team/db";
import { toTeamMemberRows } from "@/features/team/members";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandSettingsPage() {
  const { user, brand } = await requireBrand();
  const [settings, memberSources, locale] = await Promise.all([
    getBrandBillingSettings(brand.organizationId),
    getOrganizationTeamMembers(brand.organizationId),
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
      paymentTerms={settings.paymentTerms}
      currency={settings.currency}
      members={members}
      locale={locale}
    />
  );
}
