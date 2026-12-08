"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { useMotionTransition } from "@/components/shared/motion";
import { NameInput } from "@/components/shared/name-input";
import Brand from "@/components/shared/navigation/brand";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { Button } from "@/components/ui/button";
import { CountryCombobox } from "@/components/ui/country-combobox";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { completeOnboardingAction } from "@/features/creator-app/actions/complete-onboarding";
import { OnboardingChannelRows } from "@/features/creator-app/components/onboarding-channel-rows";
import { OnboardingPayoutsStep } from "@/features/creator-app/components/onboarding-payouts-step";
import { OnboardingSelfBillingField } from "@/features/creator-app/components/onboarding-self-billing-field";
import {
  BackButton,
  FieldHint,
  StepLayout,
} from "@/features/creator-app/components/onboarding-step";
import {
  type CompleteOnboardingInput,
  completeOnboardingSchema,
} from "@/features/creator-app/onboarding-schema";
import { STRIPE_CONNECT_COUNTRY_OPTIONS } from "@/features/creators/stripe-supported-countries";
import { enterExitVariants } from "@/lib/motion-tokens";

type Step = 1 | 2 | 3;

const TOTAL_STEPS = 3;

export function OnboardingWizard({
  isComplete,
  defaultValues,
}: {
  isComplete: boolean;
  defaultValues: {
    creatorName: string;
    yourName: string;
    country?: CompleteOnboardingInput["country"];
  };
}) {
  const router = useRouter();
  const [redirectHome] = useState(isComplete);
  const [step, setStep] = useState<Step>(1);
  const transition = useMotionTransition("enter");

  useEffect(() => {
    if (redirectHome) router.replace("/creator");
  }, [redirectHome, router]);

  const form = useForm<CompleteOnboardingInput>({
    resolver: zodResolver(completeOnboardingSchema),
    mode: "onTouched",
    defaultValues: {
      ...defaultValues,
      channels: [{ platform: "youtube", handle: "", url: "" }],
    },
  });

  const { executeAsync, isPending } = useAction(completeOnboardingAction, {
    onSuccess: () => setStep(3),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not save your details");
    },
  });

  if (redirectHome) return null;

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <div className="h-0.5 bg-border/60">
        <motion.div
          className="h-full bg-primary"
          initial={false}
          // biome-ignore lint/plugin: progress width in percent, not money
          animate={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          transition={transition}
        />
      </div>
      <header className="flex h-[60px] items-center justify-between px-4 md:px-8">
        <Brand className="w-[108px]" />
        <ModeToggle />
      </header>
      <main className="mx-auto w-full max-w-[432px] px-4 pt-16 pb-16 md:pt-24">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            variants={enterExitVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={transition}
          >
            {step === 1 && (
              <ProfileStep form={form} onContinue={() => setStep(2)} />
            )}
            {step === 2 && (
              <form
                onSubmit={form.handleSubmit((values) => executeAsync(values))}
                noValidate
              >
                <StepLayout
                  title="Where do you publish?"
                  description="Add at least one channel. The same platform can appear more than once."
                >
                  <OnboardingChannelRows control={form.control} />
                  <OnboardingSelfBillingField control={form.control} />
                  <div className="flex flex-col gap-2">
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={isPending}
                    >
                      Continue
                      {isPending && <SpinnerIcon className="animate-spin" />}
                    </Button>
                    <BackButton onClick={() => setStep(1)} />
                  </div>
                </StepLayout>
              </form>
            )}
            {step === 3 && (
              <StepLayout
                title="Set up payouts"
                description="One last step. Have these ready:"
              >
                <OnboardingPayoutsStep onBack={() => setStep(2)} />
              </StepLayout>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

function ProfileStep({
  form,
  onContinue,
}: {
  form: ReturnType<typeof useForm<CompleteOnboardingInput>>;
  onContinue: () => void;
}) {
  const [creatorName, yourName, country] = useWatch({
    control: form.control,
    name: ["creatorName", "yourName", "country"],
  });
  const isFilled =
    creatorName.trim().length > 0 &&
    yourName.trim().length > 0 &&
    Boolean(country);

  async function handleContinue() {
    const isValid = await form.trigger(["creatorName", "yourName", "country"]);
    if (isValid) onContinue();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void handleContinue();
      }}
      noValidate
    >
      <StepLayout
        title="Welcome to Eggflame"
        description="Three quick steps and you are ready for your first campaign."
      >
        <FieldGroup className="min-h-[260px] gap-[18px]">
          <Controller
            control={form.control}
            name="creatorName"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-2">
                <FieldLabel
                  htmlFor="creatorName"
                  required
                  className="text-small"
                >
                  Creator name
                </FieldLabel>
                <NameInput
                  {...field}
                  id="creatorName"
                  placeholder="How brands know you"
                  aria-invalid={fieldState.invalid || undefined}
                  autoFocus
                />
                <FieldHint>
                  Brands see this on every campaign you join.
                </FieldHint>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="yourName"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-2">
                <FieldLabel htmlFor="yourName" required className="text-small">
                  Your name
                </FieldLabel>
                <Input
                  {...field}
                  id="yourName"
                  placeholder="Full name"
                  autoComplete="name"
                  aria-invalid={fieldState.invalid || undefined}
                />
                {fieldState.error ? (
                  <FieldError errors={[fieldState.error]} />
                ) : (
                  <FieldHint>Goes on your self-billed invoices.</FieldHint>
                )}
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="country"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-2">
                <FieldLabel required className="text-small">
                  Country
                </FieldLabel>
                <CountryCombobox
                  value={field.value}
                  onChange={(code) => {
                    field.onChange(code);
                    field.onBlur();
                  }}
                  placeholder="Choose a country"
                  invalid={fieldState.invalid}
                  items={STRIPE_CONNECT_COUNTRY_OPTIONS}
                />
                {fieldState.error ? (
                  <FieldError errors={[fieldState.error]} />
                ) : (
                  <FieldHint>Where you pay taxes.</FieldHint>
                )}
              </Field>
            )}
          />
        </FieldGroup>
        <Button type="submit" className="w-full" disabled={!isFilled}>
          Continue
        </Button>
      </StepLayout>
    </form>
  );
}
