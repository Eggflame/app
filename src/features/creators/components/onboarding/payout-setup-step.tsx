"use client";

import { ArrowRight, Info, Lock, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function PayoutSetupStep({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center p-8 text-center">
        <div className="border-muted mb-6 flex items-center justify-center rounded-lg border p-6">
          <div className="flex items-center gap-2">
            <div className="bg-primary flex size-10 items-center justify-center rounded-lg">
              <span className="text-primary-foreground text-lg font-bold">S</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold uppercase tracking-wider">
                Stripe
              </span>
              <span className="border-muted-foreground/30 text-muted-foreground rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                Connect
              </span>
            </div>
          </div>
        </div>

        <h2 className="text-2xl font-bold">Payout Setup</h2>
        <p className="text-muted-foreground mt-2 max-w-md">
          Secure your earnings with industry-leading financial infrastructure
          provided by Stripe Connect.
        </p>

        <Button
          className="mt-6 w-full max-w-md"
          size="lg"
          onClick={() => {
            // Placeholder — will redirect to Stripe Connect onboarding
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

        <div className="text-muted-foreground mt-6 flex items-center justify-center gap-6 text-xs font-medium uppercase tracking-wider">
          <span className="flex items-center gap-1.5">
            <Lock className="size-3" /> Encrypted
          </span>
          <span className="flex items-center gap-1.5">
            <Shield className="size-3" /> Secure
          </span>
          <span className="flex items-center gap-1.5">
            <Shield className="size-3" /> PCI Compliant
          </span>
        </div>
      </Card>

      <div className="flex gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          ← Back
        </Button>
      </div>
    </div>
  );
}
