"use client";

import {
  type ComponentProps,
  createContext,
  useCallback,
  useContext,
  useMemo,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface StepperContextValue {
  currentStep: number;
  totalSteps: number;
  progress: number;
  next: () => void;
  back: () => void;
  goToStep: (step: number) => void;
}

const StepperContext = createContext<StepperContextValue | null>(null);

export function useStepper() {
  const ctx = useContext(StepperContext);
  if (!ctx) throw new Error("useStepper must be used within <Stepper>");
  return ctx;
}

// ---------------------------------------------------------------------------
// Stepper (root provider)
// ---------------------------------------------------------------------------

interface StepperProps extends ComponentProps<"div"> {
  totalSteps: number;
  currentStep: number;
  onStepChange: (step: number) => void;
}

export function Stepper({
  totalSteps,
  currentStep,
  onStepChange,
  className,
  children,
  ...props
}: StepperProps) {
  const next = useCallback(() => {
    onStepChange(Math.min(currentStep + 1, totalSteps - 1));
  }, [currentStep, totalSteps, onStepChange]);

  const back = useCallback(() => {
    onStepChange(Math.max(currentStep - 1, 0));
  }, [currentStep, onStepChange]);

  const goToStep = useCallback(
    (step: number) => {
      onStepChange(Math.max(0, Math.min(step, totalSteps - 1)));
    },
    [totalSteps, onStepChange],
  );

  const progress = ((currentStep + 1) / totalSteps) * 100;

  const value = useMemo<StepperContextValue>(
    () => ({ currentStep, totalSteps, progress, next, back, goToStep }),
    [currentStep, totalSteps, progress, next, back, goToStep],
  );

  return (
    <StepperContext.Provider value={value}>
      <div
        data-slot="stepper"
        className={cn("mx-auto w-full max-w-2xl py-8", className)}
        {...props}
      >
        {children}
      </div>
    </StepperContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// StepperHeader
// ---------------------------------------------------------------------------

export function StepperHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mb-8", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// StepperLabel  — "STEP X OF Y" + "X% Complete"
// ---------------------------------------------------------------------------

export function StepperLabel({ className, ...props }: ComponentProps<"div">) {
  const { currentStep, totalSteps, progress } = useStepper();

  return (
    <div
      className={cn("mb-1 flex items-center justify-between", className)}
      {...props}
    >
      <p className="text-primary text-xs font-semibold uppercase tracking-wider">
        Step {currentStep + 1} of {totalSteps}
      </p>
      <span className="text-muted-foreground text-sm">
        {Math.round(progress)}% Complete
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// StepperTitle
// ---------------------------------------------------------------------------

export function StepperTitle({ className, ...props }: ComponentProps<"h1">) {
  return <h1 className={cn("mb-3 text-2xl font-bold", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// StepperProgress — segmented progress bar
// ---------------------------------------------------------------------------

export function StepperProgress({
  className,
  ...props
}: ComponentProps<"div">) {
  const { currentStep, totalSteps } = useStepper();

  return (
    <div className={cn("flex gap-1.5", className)} {...props}>
      {Array.from({ length: totalSteps }).map((_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: static array of segments
          key={i}
          className={cn(
            "h-1.5 flex-1 rounded-full transition-colors",
            i <= currentStep ? "bg-primary" : "bg-muted",
          )}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// StepperNavigation — step labels with circle indicators
// ---------------------------------------------------------------------------

interface StepperNavigationProps extends ComponentProps<"div"> {
  labels: string[];
  disabledSteps?: number[];
}

export function StepperNavigation({
  labels,
  disabledSteps = [],
  className,
  ...props
}: StepperNavigationProps) {
  const { currentStep, goToStep } = useStepper();

  return (
    <div className={cn("mt-3 flex gap-6", className)} {...props}>
      {labels.map((label, i) => {
        const isCompleted = i < currentStep;
        const isCurrent = i === currentStep;
        const isDisabled = i > currentStep || disabledSteps.includes(i);

        return (
          <button
            key={label}
            type="button"
            onClick={() => {
              if (!isDisabled && isCompleted) goToStep(i);
            }}
            disabled={isDisabled}
            className={cn(
              "flex items-center gap-1.5 text-sm",
              isCurrent && "text-foreground font-medium",
              isCompleted &&
                !isDisabled &&
                "text-muted-foreground hover:text-foreground cursor-pointer",
              !isCurrent &&
                !isCompleted &&
                "text-muted-foreground/50 cursor-default",
              isDisabled &&
                !isCurrent &&
                "text-muted-foreground/50 cursor-default",
            )}
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-xs",
                isCompleted && "bg-primary text-primary-foreground",
                isCurrent && "border-primary border-2",
                !isCompleted &&
                  !isCurrent &&
                  "border-muted-foreground/30 border",
              )}
            >
              {isCompleted ? "✓" : ""}
            </span>
            {label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// StepperContent — conditionally renders children for a given step
// ---------------------------------------------------------------------------

interface StepperContentProps extends ComponentProps<"div"> {
  step: number;
}

export function StepperContent({
  step,
  children,
  ...props
}: StepperContentProps) {
  const { currentStep } = useStepper();
  if (step !== currentStep) return null;

  return <div {...props}>{children}</div>;
}

// ---------------------------------------------------------------------------
// StepperActions — layout wrapper for action buttons
// ---------------------------------------------------------------------------

export function StepperActions({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mt-4 flex gap-2", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// StepperBack — back button with default back() behavior
// ---------------------------------------------------------------------------

export function StepperBack({
  onClick,
  variant = "outline",
  children,
  ...props
}: ComponentProps<typeof Button>) {
  const { back } = useStepper();

  return (
    <Button
      type="button"
      variant={variant}
      onClick={onClick ?? back}
      {...props}
    >
      {children ?? "Back"}
    </Button>
  );
}
