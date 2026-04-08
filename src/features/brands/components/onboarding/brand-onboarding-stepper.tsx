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
import type { BrandOnboardingData } from "@/features/brands/schemas";
import { BillingInfoStep } from "./billing-info-step";
import { CompletedStep } from "./completed-step";

const STEP_LABELS = ["Billing", "Completed"] as const;

export function BrandOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: BrandOnboardingData;
}) {
  const [currentStep, setCurrentStep] = useState(initialStep);

  return (
    <Stepper
      totalSteps={STEP_LABELS.length}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
    >
      <StepperHeader>
        <StepperLabel />
        <StepperTitle>{STEP_LABELS[currentStep]}</StepperTitle>
        <StepperProgress />
        <StepperNavigation labels={[...STEP_LABELS]} />
      </StepperHeader>

      <StepperContent step={0}>
        <BillingInfoStep defaultValues={initialData.billingInfo} />
      </StepperContent>

      <StepperContent step={1}>
        <CompletedStep />
      </StepperContent>
    </Stepper>
  );
}
