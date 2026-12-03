"use client";

import { type Control, Controller } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import type { CompleteOnboardingInput } from "@/features/creator-app/onboarding-schema";

export function OnboardingSelfBillingField({
  control,
}: {
  control: Control<CompleteOnboardingInput>;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card/40 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">Self-billing</h2>
        <p className="text-xs text-muted-foreground">
          Eggflame issues an invoice for each payout on your behalf. You do not
          have to send invoices yourself. The invoice shows your name and tax
          details, and you can still see it in your Stripe account. You can ask
          Eggflame to stop at any time.
        </p>
      </div>
      <Controller
        control={control}
        name="selfBillingAccepted"
        render={({ field, fieldState }) => (
          <Field
            orientation="horizontal"
            data-invalid={fieldState.invalid}
            className="items-start gap-2.5"
          >
            <Checkbox
              id="selfBillingAccepted"
              checked={field.value === true}
              onCheckedChange={(checked) => field.onChange(checked === true)}
              onBlur={field.onBlur}
              aria-invalid={fieldState.invalid || undefined}
              className="mt-0.5"
            />
            <div className="flex flex-col gap-1">
              <FieldLabel
                htmlFor="selfBillingAccepted"
                className="text-[13px] leading-snug"
              >
                I agree that Eggflame issues invoices on my behalf
                (self-billing)
              </FieldLabel>
              <FieldError errors={[fieldState.error]} />
            </div>
          </Field>
        )}
      />
    </div>
  );
}
