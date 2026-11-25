import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Separator } from "@/components/ui/separator";
import { AccountSettings } from "@/features/account/components/account-settings";
import { formatUtcShortDay } from "../home";
import { type BrandTeamMemberRow, formatBrandPaymentTerms } from "../settings";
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
  members: BrandTeamMemberRow[];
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
        <div className="divide-y divide-border">
          {members.map((member) => (
            <div
              key={member.id}
              className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  aria-hidden
                  className={
                    member.isPending
                      ? "flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-[11px] font-medium text-muted-foreground"
                      : "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground"
                  }
                >
                  {member.initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {member.isPending
                      ? member.email
                      : member.name || member.email}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {member.isPending
                      ? `Invited on ${formatUtcShortDay(member.invitedAt, locale)}. Not accepted yet.`
                      : member.email}
                  </p>
                </div>
              </div>
              {member.isPending ? (
                <StatusBadge status="invited" />
              ) : member.isCurrentUser ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  You
                </span>
              ) : null}
            </div>
          ))}
        </div>
        {members.length <= 1 && (
          <p className="text-xs text-muted-foreground">
            You are the only member on this account.
          </p>
        )}
      </SectionShell>

      <Separator />

      <SectionShell title="Account" description="Your name and password.">
        <AccountSettings userName={userName} />
      </SectionShell>
    </div>
  );
}
