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
import type { CreatorOnboardingData } from "@/features/creators/schemas";
import { ChannelPortfolioStep } from "./channel-portfolio-step";
import { CompletedStep } from "./completed-step";
import { CreatorIdentityStep } from "./creator-identity-step";
import { PayoutSetupStep } from "./payout-setup-step";

const STEP_LABELS = ["Identity", "Portfolio", "Payout", "Completed"] as const;

export function CreatorOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: CreatorOnboardingData;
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
        <CreatorIdentityStep defaultValues={initialData.creatorIdentity} />
      </StepperContent>

      <StepperContent step={1}>
        <ChannelPortfolioStep defaultValues={initialData.channelPortfolio} />
      </StepperContent>

      <StepperContent step={2}>
        <PayoutSetupStep />
      </StepperContent>

      <StepperContent step={3}>
        <CompletedStep />
      </StepperContent>
    </Stepper>
  );
}
