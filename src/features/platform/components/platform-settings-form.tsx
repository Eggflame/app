"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminSavePlatformSettingsAction } from "@/features/platform/actions/admin-save-platform-settings";
import {
  type PlatformSettingsInput,
  platformSettingsSchema,
} from "@/features/platform/schema";

interface PlatformSettingsFormProps {
  platform: {
    legalName: string;
    contactEmail: string | null;
    address: {
      line1: string;
      line2?: string | null;
      city: string;
      state?: string | null;
      postalCode: string;
      country: string;
    } | null;
    taxId: string | null;
    taxIdType: string | null;
  };
}

export function PlatformSettingsForm({ platform }: PlatformSettingsFormProps) {
  const router = useRouter();

  const form = useForm<PlatformSettingsInput>({
    resolver: zodResolver(platformSettingsSchema),
    defaultValues: {
      legalName: platform.legalName,
      contactEmail: platform.contactEmail ?? "",
      address: {
        line1: platform.address?.line1 ?? "",
        line2: platform.address?.line2 ?? "",
        city: platform.address?.city ?? "",
        state: platform.address?.state ?? "",
        postalCode: platform.address?.postalCode ?? "",
        country: platform.address?.country ?? "",
      },
      taxId: platform.taxId ?? "",
      taxIdType: platform.taxIdType ?? "",
    },
  });

  const { executeAsync, status } = useAction(adminSavePlatformSettingsAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      toast.success("Platform settings saved");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save platform settings");
    },
  });

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: PlatformSettingsInput) {
    if (!isDirty) return;
    await executeAsync(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
      <SectionShell
        title="Legal entity"
        description="Eggflame's legal name as it should appear on issued invoices."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="legalName"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Legal name</FieldLabel>
                  <Input {...field} placeholder="Eggflame B.V." />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="contactEmail"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Billing contact email</FieldLabel>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    type="email"
                    placeholder="billing@eggflame.com"
                  />
                  <p className="text-xs text-muted-foreground">
                    Stamped on the buyer customer record Stripe uses for
                    self-billed invoices. Required by Stripe before invoices can
                    be issued.
                  </p>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <SectionShell
        title="Registered address"
        description="The address printed on self-billed invoices."
      >
        <FieldSet>
          <FieldGroup>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Controller
                control={form.control}
                name="address.line1"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Address line 1</FieldLabel>
                    <Input {...field} placeholder="Street address" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="address.line2"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Address line 2</FieldLabel>
                    <Input {...field} placeholder="Apt, suite, etc." />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="address.city"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>City</FieldLabel>
                    <Input {...field} placeholder="City" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="address.state"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>State / Province</FieldLabel>
                    <Input {...field} placeholder="State" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="address.postalCode"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Postal code</FieldLabel>
                    <Input {...field} placeholder="Postal code" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="address.country"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Country</FieldLabel>
                    <Input {...field} placeholder="Country code (e.g. NL)" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <SectionShell
        title="Tax identification"
        description="Tax ID printed on invoices (e.g. EU VAT number)."
        action={
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || !isDirty}
            className="px-4"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Save changes
          </Button>
        }
      >
        <FieldSet>
          <FieldGroup>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Controller
                control={form.control}
                name="taxId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Tax ID</FieldLabel>
                    <Input {...field} placeholder="NL123456789B01" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="taxIdType"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Tax ID type</FieldLabel>
                    <Input {...field} placeholder="eu_vat" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </FieldSet>
      </SectionShell>
    </form>
  );
}
