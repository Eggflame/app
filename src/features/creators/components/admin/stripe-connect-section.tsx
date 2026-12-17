"use client";

import { CheckIcon, ExternalLinkIcon } from "@/components/icons";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Badge } from "@/components/ui/badge";
import { NL_VAT_RATE_PERCENT } from "@/features/campaigns/invoice-totals";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { cn } from "@/lib/utils";

const VAT_TREATMENT_LABEL: Record<VatTreatment, string> = {
  nl_vat: `${NL_VAT_RATE_PERCENT}% VAT`,
  nl_vat_inclusive: `${NL_VAT_RATE_PERCENT}% VAT`,
  reverse_charge: "Reverse charge",
  none: "No VAT",
};

export function StripeConnectSection({
  stripeAccountId,
  stripeAccountUrl,
  stripeStatus,
  vatTreatment,
  taxIdTypes,
}: {
  stripeAccountId: string | null;
  stripeAccountUrl: string | null;
  stripeStatus: CreatorStripeAccount | null;
  vatTreatment: VatTreatment;
  taxIdTypes: string[];
}) {
  const isConnected = !!stripeAccountId;
  const isOnboarded = !!stripeStatus?.isDetailsSubmitted;
  const isRecipientActive = !!stripeStatus?.isRecipientActive;
  const isMerchantActive = !!stripeStatus?.isMerchantActive;
  const isVerified = stripeStatus?.isVerified ?? false;

  const isUnreadable = isConnected && stripeStatus === null;

  const overall = !isConnected
    ? { label: "Not connected", tone: "muted" as const }
    : isUnreadable
      ? {
          label: "Could not load the Stripe account status",
          tone: "muted" as const,
        }
      : isVerified
        ? { label: "Active", tone: "success" as const }
        : { label: "Onboarding incomplete", tone: "warning" as const };

  return (
    <SectionShell
      title="Stripe Connect"
      description="Account used to send payouts to this creator."
    >
      <div className="rounded-lg border bg-card/50">
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2.5">
            <StatusDot tone={overall.tone} />
            <span className="text-sm font-medium">{overall.label}</span>
          </div>
          {stripeAccountId && stripeAccountUrl ? (
            <a
              href={stripeAccountUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {stripeAccountId}
              <ExternalLinkIcon className="size-3" />
            </a>
          ) : null}
        </div>
        {isUnreadable ? null : (
          <ul className="divide-y divide-border">
            <Stage label="Account created" complete={isConnected} />
            <Stage
              label="Onboarding details submitted"
              complete={isOnboarded}
              disabled={!isConnected}
            />
            <Stage
              label="Payouts enabled"
              complete={isRecipientActive}
              disabled={!isConnected}
            />
            <Stage
              label="Invoicing enabled"
              complete={isMerchantActive}
              disabled={!isConnected}
            />
          </ul>
        )}
        {taxIdTypes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {VAT_TREATMENT_LABEL[vatTreatment]}
            </span>
            {taxIdTypes.map((type) => (
              <Badge key={type} variant="outline">
                {type}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
    </SectionShell>
  );
}

function Stage({
  label,
  complete,
  disabled,
}: {
  label: string;
  complete: boolean;
  disabled?: boolean;
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-2.5 px-4 py-2.5 text-sm",
        disabled && "text-muted-foreground/60",
      )}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border",
          complete
            ? "border-success bg-success-tint text-success"
            : "border-border bg-transparent",
        )}
      >
        {complete && <CheckIcon className="size-2.5" weight="bold" />}
      </span>
      <span className={cn(complete ? "text-foreground" : "")}>{label}</span>
    </li>
  );
}

function StatusDot({ tone }: { tone: "success" | "warning" | "muted" }) {
  return (
    <span
      className={cn(
        "size-2 rounded-full",
        tone === "success" && "bg-success",
        tone === "warning" && "bg-warning",
        tone === "muted" && "bg-muted-foreground/40",
      )}
    />
  );
}
