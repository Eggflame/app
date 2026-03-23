"use client";

import { useState } from "react";
import {
  Stepper,
  StepperContent,
  StepperHeader,
  StepperLabel,
  StepperNavigation,
  StepperProgress,
  StepperTitle,
} from "@/components/ui/stepper";
import type { BrandOnboardingData } from "@/features/brands/schemas/onboarding";
import { AccountSecurityStep } from "@/features/creators/components/onboarding/account-security-step";
import { BillingInfoStep } from "./billing-info-step";
import { CompletedStep } from "./completed-step";

const STEP_LABELS = ["Security", "Billing", "Completed"] as const;
const TOTAL_STEPS = 3;

export function BrandOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: BrandOnboardingData;
}) {
  const [currentStep, setCurrentStep] = useState(initialStep);

  // Lock step 0 navigation once past it
  const disabledSteps = currentStep > 0 ? [0] : [];

  return (
    <Stepper
      totalSteps={TOTAL_STEPS}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
    >
      <StepperHeader>
        <StepperLabel />
        <StepperTitle>{STEP_LABELS[currentStep]}</StepperTitle>
        <StepperProgress />
        <StepperNavigation
          labels={[...STEP_LABELS]}
          disabledSteps={disabledSteps}
        />
      </StepperHeader>

      <StepperContent step={0}>
        <AccountSecurityStep />
      </StepperContent>

      <StepperContent step={1}>
        <BillingInfoStep defaultValues={initialData.billingInfo} />
      </StepperContent>

      <StepperContent step={2}>
        <CompletedStep />
      </StepperContent>

    </Stepper>
  );
}
