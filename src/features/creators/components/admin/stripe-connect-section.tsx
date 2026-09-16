"use client";

import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NL_VAT_RATE_PERCENT } from "@/features/campaigns/invoice-totals";
import { adminCreateOnboardingLinkAction } from "@/features/creators/actions";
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
  creatorId,
  stripeAccountId,
  stripeAccountUrl,
  stripeStatus,
  vatTreatment,
  taxIdTypes,
}: {
  creatorId: string;
  stripeAccountId: string | null;
  stripeAccountUrl: string | null;
  stripeStatus: CreatorStripeAccount | null;
  vatTreatment: VatTreatment;
  taxIdTypes: string[];
}) {
  const [onboardingUrl, setOnboardingUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { execute: generateOnboardingLink, status: onboardingLinkStatus } =
    useAction(adminCreateOnboardingLinkAction, {
      onSuccess: ({ data }) => {
        if (!data?.url) {
          toast.error("Failed to create onboarding link");
          return;
        }
        setCopied(false);
        setOnboardingUrl(data.url);
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create onboarding link");
      },
    });
  const isGeneratingOnboardingLink = onboardingLinkStatus === "executing";

  const isConnected = !!stripeAccountId;
  const isOnboarded = !!stripeStatus?.isDetailsSubmitted;
  const isRecipientActive = !!stripeStatus?.isRecipientActive;
  const isMerchantActive = !!stripeStatus?.isMerchantActive;
  const isVerified = stripeStatus?.isVerified ?? false;

  const overall = !isConnected
    ? { label: "Not connected", tone: "muted" as const }
    : isVerified
      ? { label: "Active", tone: "success" as const }
      : { label: "Onboarding incomplete", tone: "warning" as const };

  const showOnboardingButton = isConnected && !isVerified;

  return (
    <SectionShell
      title="Stripe Connect"
      description="Account used to send payouts to this creator."
      action={
        showOnboardingButton ? (
          <Button
            type="button"
            variant="outline"
            disabled={isGeneratingOnboardingLink}
            onClick={() => generateOnboardingLink({ creatorId })}
          >
            {isGeneratingOnboardingLink && (
              <Loader2 className="size-4 animate-spin" />
            )}
            Get onboarding link
          </Button>
        ) : null
      }
    >
      <div className="rounded-lg border bg-card/50">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3">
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
              <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
        <ul className="divide-y divide-border/60">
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
        {taxIdTypes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-3 text-sm">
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
      {onboardingUrl ? (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={onboardingUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={copied ? "Copied" : "Copy onboarding link"}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(onboardingUrl);
                  setCopied(true);
                  toast.success("Onboarding link copied to clipboard");
                } catch {
                  toast.error("Failed to copy link to clipboard");
                }
              }}
            >
              {copied ? (
                <Check className="size-3.5 text-success" />
              ) : (
                <Copy className="size-3.5" />
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Send this link to the creator. It stays valid for about 30 days and
            takes them straight into Stripe onboarding when they open it.
          </p>
        </div>
      ) : null}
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
            ? "border-success bg-success/10 text-success"
            : "border-border bg-transparent",
        )}
      >
        {complete && <Check className="size-2.5" strokeWidth={3} />}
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
