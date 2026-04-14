"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminSaveBillingInfoAction } from "@/features/organizations/actions";

const schema = z.object({
  line1: z.string().min(1, "Address line 1 is required"),
  line2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().optional(),
  postalCode: z.string().min(1, "Postal code is required"),
  country: z.string().min(1, "Country is required"),
  taxId: z.string().min(1, "Tax ID is required"),
  paymentTerms: z
    .number()
    .int()
    .min(1, "Must be at least 1 day")
    .max(365, "Must be at most 365 days"),
});

type FormValues = z.infer<typeof schema>;

interface StripeBillingCardProps {
  organizationId: string;
  stripeCustomerId: string | null;
  billingAddress: {
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postalCode: string;
    country: string;
  } | null;
  taxId: string | null;
  paymentTerms: number | null;
}

export function StripeBillingCard({
  organizationId,
  stripeCustomerId,
  billingAddress,
  taxId,
  paymentTerms,
}: StripeBillingCardProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      line1: billingAddress?.line1 ?? "",
      line2: billingAddress?.line2 ?? "",
      city: billingAddress?.city ?? "",
      state: billingAddress?.state ?? "",
      postalCode: billingAddress?.postalCode ?? "",
      country: billingAddress?.country ?? "",
      taxId: taxId ?? "",
      paymentTerms: paymentTerms ?? 30,
    },
  });

  const { executeAsync: saveBilling, status } = useAction(
    adminSaveBillingInfoAction,
    {
      onSuccess: () => {
        form.reset(form.getValues());
        toast.success("Billing information saved");
        router.refresh();
      },
      onError: () => {
        toast.error("Failed to save billing information");
      },
    },
  );

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    await saveBilling({
      organizationId,
      billingAddress: {
        line1: values.line1,
        line2: values.line2,
        city: values.city,
        state: values.state,
        postalCode: values.postalCode,
        country: values.country,
      },
      taxId: values.taxId,
      paymentTerms: values.paymentTerms,
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-6">
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <Card>
          <CardHeader>
            <CardTitle>Billing Information</CardTitle>
            <CardDescription>
              Billing address and tax ID synced to Stripe.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldSet>
              <FieldGroup>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Controller
                    control={form.control}
                    name="line1"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Address Line 1</FieldLabel>
                        <Input {...field} placeholder="Street address" />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="line2"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Address Line 2</FieldLabel>
                        <Input {...field} placeholder="Apt, suite, etc." />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="city"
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
                    name="state"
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
                    name="postalCode"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Postal Code</FieldLabel>
                        <Input {...field} placeholder="Postal code" />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="country"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Country</FieldLabel>
                        <Input
                          {...field}
                          placeholder="Country code (e.g. US)"
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Controller
                    control={form.control}
                    name="taxId"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Tax ID</FieldLabel>
                        <Input
                          {...field}
                          placeholder="Tax identification number"
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="paymentTerms"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Payment Terms (days)</FieldLabel>
                        <Input
                          type="number"
                          value={field.value}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value ? Number(e.target.value) : 30,
                            )
                          }
                          placeholder="30"
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>
              </FieldGroup>
            </FieldSet>
          </CardContent>
          <CardFooter className="border-t px-6 py-4">
            <Button
              type="submit"
              disabled={!isValid || isSubmitting || !isDirty}
              size="sm"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </Button>
          </CardFooter>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Stripe Customer</CardTitle>
          <CardDescription>Stripe connection status.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                {stripeCustomerId ? (
                  <Badge variant="success">Connected</Badge>
                ) : (
                  <Badge variant="secondary">Not connected</Badge>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Customer ID</dt>
              <dd>
                {stripeCustomerId ? (
                  <a
                    href={`https://dashboard.stripe.com/customers/${stripeCustomerId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                  >
                    {stripeCustomerId.slice(0, 18)}...
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">Not set</span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
