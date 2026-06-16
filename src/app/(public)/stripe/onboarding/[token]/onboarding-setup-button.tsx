"use client";

import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createOnboardingLinkAction } from "@/features/creators/actions";

/**
 * Client CTA on the public onboarding page. On click it mints a fresh Stripe
 * Account Link via the public action and redirects the creator into Stripe.
 * Because the link is minted at the instant of the click, it is never expired
 * by the time Stripe loads.
 */
export function OnboardingSetupButton({ token }: { token: string }) {
  const { execute, status } = useAction(createOnboardingLinkAction, {
    onSuccess: ({ data }) => {
      if (!data?.url) {
        toast.error("Something went wrong. Please try again.");
        return;
      }
      window.location.assign(data.url);
    },
    onError: ({ error }) => {
      toast.error(
        error.serverError ?? "Something went wrong. Please try again.",
      );
    },
  });

  // Stay disabled after a successful mint while the browser navigates to Stripe.
  const isBusy = status === "executing" || status === "hasSucceeded";

  return (
    <Button
      type="button"
      className="w-full"
      disabled={isBusy}
      onClick={() => execute({ token })}
    >
      {isBusy && <Loader2 className="size-4 animate-spin" />}
      Set up your payment account
    </Button>
  );
}
