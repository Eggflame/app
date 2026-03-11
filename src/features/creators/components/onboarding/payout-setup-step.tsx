"use client";

import { ArrowRight, Info } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import stripeLogo from "@/components/icons/powered_by_stripe.svg";

export function PayoutSetupStep({
  onBack,
  onNext,
}: {
  onBack: () => void;
  onNext: () => void;
}) {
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
          onClick={() => {
            // Simulate Stripe flow complete
            onNext();
          }}
        >
          Begin Stripe Verification
          <ArrowRight className="ml-2 size-4" />
        </Button>

        <div className="bg-muted/50 mt-4 flex items-start gap-3 rounded-md p-4 text-left">
          <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <p className="text-muted-foreground text-sm">
            You will be redirected to Stripe to securely complete your 4-step
            identity and banking setup. This information is never stored on our
            servers.
          </p>
        </div>

        {/* Security badges removed here */}
        
        <div className="mt-8 flex items-center justify-center grayscale opacity-80">
          <Image src={stripeLogo} alt="Powered by Stripe" className="h-8 w-auto" />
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
