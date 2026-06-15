"use client";

import { Button } from "@/components/ui/button";

/**
 * Client CTA on the public onboarding page. Wired to the public mint action in
 * a follow-up step: on click it will mint a fresh Stripe Account Link and
 * redirect the creator into Stripe via window.location.assign, showing a
 * spinner while the mint call runs.
 */
export function OnboardingSetupButton({ token: _token }: { token: string }) {
  return (
    <Button type="button" className="w-full" disabled>
      Set up your payment account
    </Button>
  );
}
