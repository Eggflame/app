"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel, FieldSet } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  adminCreateOnboardingLinkAction,
  adminUpdateCreatorSettingsAction,
} from "@/features/creators/actions";
import { cn } from "@/lib/utils";

const payoutModeSchema = z.object({
  payoutMode: z.enum(["auto", "manual"]),
});

type PayoutModeValues = z.infer<typeof payoutModeSchema>;

type PlatformEntry = {
  platform:
    | "youtube"
    | "instagram"
    | "tiktok"
    | "twitter"
    | "linkedin"
    | "substack"
    | "other";
  followerCount: number;
};

interface PayoutsSectionProps {
  organizationId: string;
  creatorId: string;
  payoutMode: string;
  platformMetadata: PlatformEntry[] | null;
  stripeAccountId: string | null;
  stripeStatus: {
    isDetailsSubmitted: boolean;
    canReceivePayouts: boolean;
    currentlyDue: (string | null | undefined)[];
  } | null;
}

export function PayoutsSection({
  organizationId,
  creatorId,
  payoutMode,
  platformMetadata,
  stripeAccountId,
  stripeStatus,
}: PayoutsSectionProps) {
  return (
    <div className="space-y-8">
      <PayoutModeSection
        organizationId={organizationId}
        payoutMode={payoutMode}
        platformMetadata={platformMetadata}
      />
      <StripeConnectSection
        creatorId={creatorId}
        stripeAccountId={stripeAccountId}
        stripeStatus={stripeStatus}
      />
    </div>
  );
}

function PayoutModeSection({
  organizationId,
  payoutMode,
  platformMetadata,
}: {
  organizationId: string;
  payoutMode: string;
  platformMetadata: PlatformEntry[] | null;
}) {
  const router = useRouter();

  const form = useForm<PayoutModeValues>({
    resolver: zodResolver(payoutModeSchema),
    defaultValues: {
      payoutMode: (payoutMode as "auto" | "manual") ?? "manual",
    },
  });

  const { executeAsync, status } = useAction(adminUpdateCreatorSettingsAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      toast.success("Payout mode saved");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save payout mode");
    },
  });

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;

  async function onSubmit(values: PayoutModeValues) {
    if (!isDirty) return;
    await executeAsync({
      organizationId,
      payoutMode: values.payoutMode,
      platformMetadata: platformMetadata ?? [],
    });
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <SectionShell
        title="Payout mode"
        description="How payouts are released after deliverables are approved."
        action={
          <Button
            type="submit"
            disabled={isSubmitting || !isDirty}
            className="px-4"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Save changes
          </Button>
        }
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="payoutMode"
              render={({ field }) => (
                <Field>
                  <FieldLabel>Mode</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="max-w-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="auto">Automatic</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Automatic releases payouts as soon as a deliverable is
                    approved. Manual requires admin sign-off.
                  </p>
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
    </form>
  );
}

function StripeConnectSection({
  creatorId,
  stripeAccountId,
  stripeStatus,
}: {
  creatorId: string;
  stripeAccountId: string | null;
  stripeStatus: {
    isDetailsSubmitted: boolean;
    canReceivePayouts: boolean;
    currentlyDue: (string | null | undefined)[];
  } | null;
}) {
  const { execute: generateOnboardingLink, status: onboardingLinkStatus } =
    useAction(adminCreateOnboardingLinkAction, {
      onSuccess: async ({ data }) => {
        if (!data?.url) {
          toast.error("Failed to create onboarding link");
          return;
        }
        try {
          await navigator.clipboard.writeText(data.url);
          toast.success("Onboarding link copied to clipboard");
        } catch {
          toast.error("Failed to copy link to clipboard");
        }
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create onboarding link");
      },
    });
  const isGeneratingOnboardingLink = onboardingLinkStatus === "executing";

  const isConnected = !!stripeAccountId;
  const isOnboarded = !!stripeStatus?.isDetailsSubmitted;
  const canPayout = !!stripeStatus?.canReceivePayouts;

  const overall = !isConnected
    ? { label: "Not connected", tone: "muted" as const }
    : !isOnboarded
      ? { label: "Onboarding incomplete", tone: "warning" as const }
      : !canPayout
        ? { label: "Onboarding incomplete", tone: "warning" as const }
        : { label: "Active", tone: "success" as const };

  const requirements =
    stripeStatus?.currentlyDue.filter((r): r is string => r != null) ?? [];

  return (
    <SectionShell
      title="Stripe Connect"
      description="Account used to send payouts to this creator."
      action={
        <Button
          type="button"
          variant="outline"
          disabled={!isConnected || isGeneratingOnboardingLink}
          onClick={() => generateOnboardingLink({ creatorId })}
        >
          {isGeneratingOnboardingLink && (
            <Loader2 className="size-4 animate-spin" />
          )}
          Generate onboarding link
        </Button>
      }
    >
      <div className="rounded-lg border bg-card/50">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <StatusDot tone={overall.tone} />
            <span className="text-sm font-medium">{overall.label}</span>
          </div>
          {stripeAccountId ? (
            <a
              href={`https://dashboard.stripe.com/connect/accounts/${stripeAccountId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {stripeAccountId}
              <ExternalLink className="h-3 w-3" />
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
            complete={canPayout}
            disabled={!isConnected}
          />
        </ul>
        {requirements.length > 0 && (
          <div className="border-t border-border/60 px-4 py-3 text-sm">
            <p className="mb-1.5 font-medium">Pending requirements</p>
            <ul className="list-disc list-inside space-y-0.5 text-muted-foreground">
              {requirements.map((req) => (
                <li key={req}>{req}</li>
              ))}
            </ul>
          </div>
        )}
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
