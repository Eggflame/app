"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ExternalLinkIcon, SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { connectStripeAction } from "@/features/creator-app/actions/connect-stripe";

export function ConnectStripeButton({
  label,
  className,
  variant = "default",
  size = "sm",
}: {
  label: string;
  className?: string;
  variant?: "default" | "outline";
  size?: "sm" | "default";
}) {
  const { executeAsync, isPending, hasSucceeded } =
    useAction(connectStripeAction);
  const isBusy = isPending || hasSucceeded;

  async function connect() {
    const result = await executeAsync();
    if (!result.data) {
      toast.error(result.serverError ?? "Could not reach Stripe");
      return;
    }
    window.location.assign(result.data.url);
  }

  return (
    <Button
      size={size}
      variant={variant}
      onClick={connect}
      disabled={isBusy}
      className={className}
    >
      {label}
      {isBusy ? <SpinnerIcon className="animate-spin" /> : <ExternalLinkIcon />}
    </Button>
  );
}
