"use client";

import { useOnboardingStepper } from "@/features/creators/hooks/use-onboarding-stepper";
import type { CreatorOnboardingData } from "@/features/creators/schemas/onboarding";
import { AccountSecurityStep } from "./account-security-step";
import { ChannelPortfolioStep } from "./channel-portfolio-step";
import { CompletedStep } from "./completed-step";
import { CreatorIdentityStep } from "./creator-identity-step";
import { PayoutSetupStep } from "./payout-setup-step";

const STEP_LABELS = [
  "Basics",
  "Identity",
  "Portfolio",
  "Payout",
  "Completed",
] as const;

export function CreatorOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: CreatorOnboardingData;
}) {
  const stepper = useOnboardingStepper({ initialStep, initialData });

  return (
    <div className="mx-auto w-full max-w-2xl py-8">
      <div className="mb-8">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-primary text-xs font-semibold uppercase tracking-wider">
            Step {stepper.currentStep + 1} of {stepper.totalSteps}
          </p>
          <span className="text-muted-foreground text-sm">
            {Math.round(stepper.progress)}% Complete
          </span>
        </div>

        <h1 className="mb-3 text-2xl font-bold">
          {STEP_LABELS[stepper.currentStep]}
        </h1>

        <div className="flex gap-1.5">
          {Array.from({ length: stepper.totalSteps }).map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                i <= stepper.currentStep ? "bg-primary" : "bg-muted"
              }`}
            />
          ))}
        </div>

        <div className="mt-3 flex gap-6">
          {STEP_LABELS.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                if (i === 0 && stepper.currentStep > 0) return; // Prevent going back to Account Security
                if (i < stepper.currentStep) stepper.goToStep(i);
              }}
              disabled={
                i > stepper.currentStep || (i === 0 && stepper.currentStep > 0)
              }
              className={`flex items-center gap-1.5 text-sm ${
                i === stepper.currentStep
                  ? "text-foreground font-medium"
                  : i < stepper.currentStep
                    ? "text-muted-foreground hover:text-foreground cursor-pointer"
                    : "text-muted-foreground/50 cursor-default hover:text-muted"
              }`}
            >
              <span
                className={`flex size-5 items-center justify-center rounded-full text-xs ${
                  i < stepper.currentStep
                    ? i === 0
                      ? "bg-muted-foreground/30 text-muted-foreground" // Disabled look for step 0
                      : "bg-primary text-primary-foreground"
                    : i === stepper.currentStep
                      ? "border-primary border-2"
                      : "border-muted-foreground/30 border"
                }`}
              >
                {i < stepper.currentStep ? "✓" : ""}
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>

      {stepper.currentStep === 0 && (
        <AccountSecurityStep
          onNext={() => {
            stepper.next();
          }}
        />
      )}

      {stepper.currentStep === 1 && (
        <CreatorIdentityStep
          defaultValues={stepper.data.creatorIdentity}
          onNext={(data) => {
            stepper.saveStepData("creatorIdentity", data);
            stepper.next();
          }}
        />
      )}

      {stepper.currentStep === 2 && (
        <ChannelPortfolioStep
          defaultValues={stepper.data.channelPortfolio}
          onNext={(data) => {
            stepper.saveStepData("channelPortfolio", data);
            stepper.next();
          }}
          onBack={stepper.back}
        />
      )}

      {stepper.currentStep === 3 && (
        <PayoutSetupStep onBack={stepper.back} onNext={() => stepper.next()} />
      )}

      {stepper.currentStep === 4 && <CompletedStep onBack={stepper.back} />}
    </div>
  );
}
