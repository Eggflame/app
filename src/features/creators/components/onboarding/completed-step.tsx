"use client";

import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useOnboardingStepper } from "@/features/creators/hooks/use-onboarding-stepper";

export function CompletedStep() {
  const stepper = useOnboardingStepper();

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center p-8 text-center pt-12">
        <div className="mb-6 flex items-center justify-center">
          <div className="bg-primary/10 flex size-20 items-center justify-center rounded-full">
            <CheckCircle2 className="text-primary size-10" />
          </div>
        </div>

        <h2 className="text-2xl font-bold">You're All Set!</h2>
        <p className="text-muted-foreground mt-2 max-w-md">
          Your profile is under review. We will notify you once your application
          has been approved and you can start applying to campaigns.
        </p>

        <Button
          className="mt-8 w-full max-w-sm"
          onClick={() => {
            // Placeholder: redirect to dashboard
            window.location.href = "/";
          }}
        >
          Go to Dashboard
        </Button>
      </Card>
      
      {/* For local dev testing we can allow going back to see data */}
      <div className="flex gap-3">
        <Button type="button" variant="outline" onClick={stepper.back}>
          Back
        </Button>
      </div>
    </div>
  );
}
