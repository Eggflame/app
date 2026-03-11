"use client";

import { useCallback, useEffect, useState } from "react";
import type { CreatorOnboardingData } from "@/features/creators/schemas/onboarding";

const STORAGE_KEY = "creator-onboarding";
const TOTAL_STEPS = 5;

function loadFromStorage(): {
  step: number;
  data: CreatorOnboardingData;
} {
  if (typeof window === "undefined") return { step: 0, data: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { step: 0, data: {} };
    return JSON.parse(raw);
  } catch {
    return { step: 0, data: {} };
  }
}

function saveToStorage(step: number, data: CreatorOnboardingData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ step, data }));
}

export function useOnboardingStepper({
  userOnboardingComplete,
}: {
  userOnboardingComplete?: boolean;
} = {}) {
  const [currentStep, setCurrentStep] = useState(0);
  const [data, setData] = useState<CreatorOnboardingData>({});
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const stored = loadFromStorage();
    if (stored.step === 0 && userOnboardingComplete) {
      setCurrentStep(1);
      saveToStorage(1, stored.data);
    } else {
      setCurrentStep(stored.step);
    }
    setData(stored.data);
    setIsLoaded(true);
  }, [userOnboardingComplete]);

  const saveStepData = useCallback(
    <K extends keyof CreatorOnboardingData>(
      key: K,
      stepData: CreatorOnboardingData[K]
    ) => {
      setData((prev) => {
        const next = { ...prev, [key]: stepData };
        saveToStorage(currentStep, next);
        return next;
      });
    },
    [currentStep]
  );

  const next = useCallback(() => {
    setCurrentStep((prev) => {
      const nextStep = Math.min(prev + 1, TOTAL_STEPS - 1);
      const stored = loadFromStorage();
      saveToStorage(nextStep, stored.data);
      return nextStep;
    });
  }, []);

  const back = useCallback(() => {
    setCurrentStep((prev) => {
      const nextStep = Math.max(prev - 1, 0);
      const stored = loadFromStorage();
      saveToStorage(nextStep, stored.data);
      return nextStep;
    });
  }, []);

  const goToStep = useCallback((step: number) => {
    const clamped = Math.max(0, Math.min(step, TOTAL_STEPS - 1));
    setCurrentStep(clamped);
    const stored = loadFromStorage();
    saveToStorage(clamped, stored.data);
  }, []);

  const progress = ((currentStep + 1) / TOTAL_STEPS) * 100;

  return {
    currentStep,
    totalSteps: TOTAL_STEPS,
    data,
    isLoaded,
    progress,
    saveStepData,
    next,
    back,
    goToStep,
  };
}
