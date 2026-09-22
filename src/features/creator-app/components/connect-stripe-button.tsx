"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { connectStripeAction } from "@/features/creator-app/actions/connect-stripe";

export function ConnectStripeButton({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const { execute, isPending, hasSucceeded } = useAction(connectStripeAction, {
    onSuccess: ({ data }) => {
      if (data) window.location.assign(data.url);
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not reach Stripe");
    },
  });
  const isBusy = isPending || hasSucceeded;

  return (
    <Button
      size="sm"
      onClick={() => execute()}
      disabled={isBusy}
      className={className}
    >
      {label}
      {isBusy ? <Loader2 className="animate-spin" /> : <ExternalLink />}
    </Button>
  );
}
