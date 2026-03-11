"use client";

import { Info } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import StripeLogo from "@/components/icons/powered_by_stripe.svg";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { startPayoutSetupAction } from "../../actions/onboarding";

export function PayoutSetupStep({
  onBack,
  onNext,
}: {
  onBack: () => void;
  onNext: () => void;
}) {
  const router = useRouter();
  const { executeAsync, isPending } = useAction(startPayoutSetupAction, {
    onSettled: ({ result }) => {
      if (result.data) {
        router.push(result.data);
      }
    },
  });
  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center p-8 text-center pt-12">
        <h2 className="text-2xl font-bold">Payout Setup</h2>
        <p className="text-muted-foreground mt-2 max-w-md">
          Secure your earnings with industry-leading financial infrastructure
          provided by Stripe Connect.
        </p>

        <Button
          className="mt-6 w-full max-w-md"
          size="lg"
          onClick={async () => {
            await executeAsync();
          }}
          disabled={isPending}
        >
          Start Payout Setup
        </Button>

        <div className="bg-muted/50 mt-4 flex items-start gap-3 rounded-md p-4 text-left">
          <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <p className="text-muted-foreground text-sm">
            You will be redirected to Stripe to securely complete your 4-step
            identity and banking setup. This information is never stored on our
            servers.
          </p>
        </div>
        <div className="flex items-center justify-center">
          <StripeLogo className="h-10" />
        </div>
      </Card>

      <div className="flex gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
