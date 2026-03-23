"use client";

import { useCallback, useState } from "react";
import type { BrandOnboardingData } from "@/features/brands/schemas/onboarding";

const TOTAL_STEPS = 3;

export function useBrandOnboardingStepper({
  initialStep = 0,
  initialData = {},
}: {
  initialStep?: number;
  initialData?: BrandOnboardingData;
} = {}) {
  const [currentStep, setCurrentStep] = useState(initialStep);
  const [data, setData] = useState<BrandOnboardingData>(initialData);

  const saveStepData = useCallback(
    <K extends keyof BrandOnboardingData>(
      key: K,
      stepData: BrandOnboardingData[K],
    ) => {
      setData((prev) => ({ ...prev, [key]: stepData }));
    },
    [],
  );

  const next = useCallback(() => {
    setCurrentStep((prev) => Math.min(prev + 1, TOTAL_STEPS - 1));
  }, []);

  const back = useCallback(() => {
    // Clamp to step 1 (never go back to step 0 / account security)
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  }, []);

  const goToStep = useCallback((step: number) => {
    const clamped = Math.max(0, Math.min(step, TOTAL_STEPS - 1));
    setCurrentStep(clamped);
  }, []);

  const progress = ((currentStep + 1) / TOTAL_STEPS) * 100;

  return {
    currentStep,
    totalSteps: TOTAL_STEPS,
    data,
    progress,
    saveStepData,
    next,
    back,
    goToStep,
  };
}
