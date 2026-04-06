"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FieldDescription } from "@/components/ui/field";
import {
  Stepper,
  StepperContent,
  StepperHeader,
  StepperLabel,
  StepperNavigation,
  StepperProgress,
  StepperTitle,
  useStepper,
} from "@/components/ui/stepper";
import { AccountSecurityStep } from "@/features/auth/components/ui/account-security-step";
import type { CreatorOnboardingData } from "@/features/creators/schemas";
import { ChannelPortfolioStep } from "./channel-portfolio-step";
import { CompletedStep } from "./completed-step";
import { CreatorIdentityStep } from "./creator-identity-step";
import { PayoutSetupStep } from "./payout-setup-step";

export function CreatorOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: CreatorOnboardingData;
}) {
  const [currentStep, setCurrentStep] = useState(initialStep);

  const labels = [
    ...(initialData.userHasPassword ? ["Welcome"] : ["Account Security"]),
    "Identity",
    "Portfolio",
    "Payout",
    "Completed",
  ] as const;

  return (
    <Stepper
      totalSteps={labels.length}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
    >
      <StepperHeader>
        <StepperLabel />
        <StepperTitle>{labels[currentStep]}</StepperTitle>
        <StepperProgress />
        <StepperNavigation labels={[...labels]} />
      </StepperHeader>

      <StepperContent step={0}>
        {initialData.userHasPassword ? (
          <WelcomeCard />
        ) : (
          <AccountSecurityStep userHasPassword={initialData.userHasPassword} />
        )}
      </StepperContent>

      <StepperContent step={1}>
        <CreatorIdentityStep defaultValues={initialData.creatorIdentity} />
      </StepperContent>

      <StepperContent step={2}>
        <ChannelPortfolioStep defaultValues={initialData.channelPortfolio} />
      </StepperContent>

      <StepperContent step={3}>
        <PayoutSetupStep />
      </StepperContent>

      <StepperContent step={4}>
        <CompletedStep />
      </StepperContent>
    </Stepper>
  );
}

function WelcomeCard() {
  const { next } = useStepper();

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-6">
          <div>
            <h2 className="text-xl font-bold">Welcome to Eggflame!</h2>
            <FieldDescription>
              We're excited to have you on board! Let's get you set up so you
              can start collaborating with brands and earning money.
            </FieldDescription>
          </div>

          <div className="flex justify-end">
            <Button onClick={next}>Get Started</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
