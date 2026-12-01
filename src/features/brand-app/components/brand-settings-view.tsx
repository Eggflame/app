import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Separator } from "@/components/ui/separator";
import { AccountSettings } from "@/features/account/components/account-settings";
import { ApiKeySettings } from "@/features/api-keys/components/api-key-settings";
import type { ApiKeyRow } from "@/features/api-keys/db";
import { TeamSettings } from "@/features/team/components/team-settings";
import type { TeamMemberRow } from "@/features/team/members";
import { formatBrandPaymentTerms } from "../settings";
import { BrandBillingForm } from "./brand-billing-form";
import { BrandPageTitle } from "./brand-headings";

interface BrandSettingsViewProps {
  brandName: string;
  userName: string;
  billingEmail: string | null;
  billingAddress: {
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postalCode: string;
    country: string;
  } | null;
  taxId: string | null;
  taxIdType: string | null;
  paymentTerms: number | null;
  currency: string;
  members: TeamMemberRow[];
  apiKeys: ApiKeyRow[];
  locale: string;
}

export function BrandSettingsView({
  brandName,
  userName,
  billingEmail,
  billingAddress,
  taxId,
  taxIdType,
  paymentTerms,
  currency,
  members,
  apiKeys,
  locale,
}: BrandSettingsViewProps) {
  return (
    <div className="flex flex-col gap-10">
      <header className="space-y-1">
        <BrandPageTitle>Settings</BrandPageTitle>
        <p className="text-sm text-muted-foreground">{brandName}</p>
      </header>

      <SectionShell
        title="Billing details"
        description="These details appear on your next invoices. Invoices that exist do not change."
      >
        <BrandBillingForm
          billingEmail={billingEmail}
          billingAddress={billingAddress}
          taxId={taxId}
          taxIdType={taxIdType}
        />
      </SectionShell>

      <Separator />

      <SectionShell
        title="Payment terms"
        description="Eggflame sets the payment terms and the currency."
      >
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Payment terms</p>
            <p className="mt-1 text-sm font-medium text-foreground">
              {formatBrandPaymentTerms(paymentTerms)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Currency</p>
            <p className="mt-1 font-mono text-sm font-medium text-foreground">
              {currency.toUpperCase()}
            </p>
          </div>
        </div>
      </SectionShell>

      <Separator />

      <SectionShell
        title="Team"
        description="Every member sees all campaigns and invoices."
      >
        <TeamSettings members={members} locale={locale} />
      </SectionShell>

      <Separator />

      <SectionShell
        title="API keys"
        description="Keys give read access to this brand's data through the Eggflame API."
      >
        <ApiKeySettings keys={apiKeys} locale={locale} />
      </SectionShell>

      <Separator />

      <SectionShell title="Account" description="Your name and password.">
        <AccountSettings userName={userName} />
      </SectionShell>
    </div>
  );
}
