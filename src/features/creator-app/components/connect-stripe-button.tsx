"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { connectStripeAction } from "@/features/creator-app/actions/connect-stripe";
import { cn } from "@/lib/utils";

export function ConnectStripeButton({
  label,
  className,
  variant = "default",
}: {
  label: string;
  className?: string;
  variant?: "default" | "outline";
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
      size="sm"
      variant={variant}
      onClick={connect}
      disabled={isBusy}
      className={cn("h-9 md:h-8", className)}
    >
      {label}
      {isBusy ? <Loader2 className="animate-spin" /> : <ExternalLink />}
    </Button>
  );
}
