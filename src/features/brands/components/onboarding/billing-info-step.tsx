"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveBillingInfoAction } from "@/features/brands/actions/onboarding";
import {
  type BillingInfoData,
  billingInfoSchema,
} from "@/features/brands/schemas/onboarding";

export function BillingInfoStep({
  defaultValues,
  onNext,
  onBack,
}: {
  defaultValues?: BillingInfoData;
  onNext: (data: BillingInfoData) => void;
  onBack?: () => void;
}) {
  const form = useForm<BillingInfoData>({
    resolver: zodResolver(billingInfoSchema),
    defaultValues: defaultValues ?? {
      billingAddress: {
        line1: "",
        line2: "",
        city: "",
        state: "",
        postalCode: "",
        country: "",
      },
      taxId: "",
    },
  });

  const { executeAsync, isPending } = useAction(saveBillingInfoAction, {
    onSuccess: () => {
      onNext(form.getValues());
    },
    onError: () => {
      toast.error("Failed to save billing info.");
    },
  });

  const onSubmit = async (data: BillingInfoData) => {
    await executeAsync(data);
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      <Card className="p-6">
        <FieldGroup>
          <div>
            <h2 className="text-xl font-bold">Billing Information</h2>
            <FieldDescription>
              Enter your company&apos;s billing address and optional tax ID.
            </FieldDescription>
          </div>

          <Controller
            name="billingAddress.line1"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Address Line 1</FieldLabel>
                <Input {...field} placeholder="123 Main Street" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="billingAddress.line2"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Address Line 2 (Optional)</FieldLabel>
                <Input {...field} placeholder="Suite 100" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <div className="grid grid-cols-2 gap-4">
            <Controller
              name="billingAddress.city"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>City</FieldLabel>
                  <Input {...field} placeholder="New York" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              name="billingAddress.state"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>State / Province (Optional)</FieldLabel>
                  <Input {...field} placeholder="NY" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              name="billingAddress.postalCode"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Postal Code</FieldLabel>
                  <Input {...field} placeholder="10001" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              name="billingAddress.country"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Country</FieldLabel>
                  <Input {...field} placeholder="US" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <Controller
            name="taxId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Tax ID</FieldLabel>
                <Input {...field} placeholder="Tax ID" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </FieldGroup>
      </Card>

      <div className="flex gap-3">
        {onBack && (
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={isPending}>
          {isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            "Continue"
          )}
        </Button>
      </div>
    </form>
  );
}
