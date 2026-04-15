"use client";

import { AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createOnboardingLinkAction } from "@/features/creators/actions";

export function StripeVerificationBanner() {
  const { executeAsync, isPending } = useAction(createOnboardingLinkAction, {
    onSuccess: ({ data }) => {
      if (data?.url) {
        window.location.href = data.url;
      }
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create onboarding link. Please try again.");
    },
  });

  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-amber-500/20 bg-amber-500/10 px-4 py-3">
      <div className="flex items-center gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />
        <div>
          <p className="text-sm font-medium">
            Complete your Stripe account setup
          </p>
          <p className="text-sm text-muted-foreground">
            You need to verify your identity to receive payouts.
          </p>
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={() => executeAsync()}
        disabled={isPending}
      >
        {isPending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <ExternalLink className="mr-2 h-4 w-4" />
        )}
        Complete setup
      </Button>
    </div>
  );
}
