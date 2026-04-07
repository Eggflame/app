"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { brandSignupAction } from "@/features/brands/actions";
import {
  type BrandSignupData,
  brandSignupSchema,
} from "@/features/brands/schemas";

export function BrandSignupForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<BrandSignupData>({
    resolver: zodResolver(brandSignupSchema),
    defaultValues: {
      ownerName: "",
      email: "",
      password: "",
      confirmPassword: "",
      companyName: "",
      slug: "",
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

  const { executeAsync, isPending } = useAction(brandSignupAction, {
    onSuccess: () => {
      toast.success("Account created! Redirecting...");
      router.push("/dashboard");
    },
    onError: () => {
      toast.error("Failed to create account.");
    },
  });

  const onSubmit = async (data: BrandSignupData) => {
    await executeAsync(data);
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <Card className="p-6">
        <FieldGroup>
          {/* Account */}
          <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            Account
          </p>

          <div className="grid grid-cols-3 gap-3">
            <Controller
              name="ownerName"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Your Name</FieldLabel>
                  <Input {...field} placeholder="John Doe" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              name="email"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Email</FieldLabel>
                  <Input
                    {...field}
                    type="email"
                    placeholder="john@company.com"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <div />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Controller
              name="password"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Password</FieldLabel>
                  <div className="relative">
                    <Input
                      {...field}
                      type={showPassword ? "text" : "password"}
                      placeholder="Create a password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              name="confirmPassword"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Confirm Password</FieldLabel>
                  <Input
                    {...field}
                    type={showPassword ? "text" : "password"}
                    placeholder="Re-enter password"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          {/* Company */}
          <p className="text-muted-foreground mt-2 text-xs font-semibold uppercase tracking-wider">
            Company
          </p>

          <div className="grid grid-cols-2 gap-3">
            <Controller
              name="companyName"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Company Name</FieldLabel>
                  <Input
                    {...field}
                    placeholder="Acme Corp"
                    onChange={(e) => {
                      field.onChange(e);
                      const slug = e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/(^-|-$)+/g, "");
                      form.setValue("slug", slug);
                    }}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              name="slug"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Slug</FieldLabel>
                  <Input {...field} placeholder="acme-corp" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          {/* Billing */}
          <p className="text-muted-foreground mt-2 text-xs font-semibold uppercase tracking-wider">
            Billing Address
          </p>

          <div className="grid grid-cols-3 gap-3">
            <Controller
              name="billingAddress.line1"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="col-span-2">
                  <FieldLabel>Address</FieldLabel>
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
                  <FieldLabel>Line 2</FieldLabel>
                  <Input {...field} placeholder="Suite 100" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-4 gap-3">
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
                  <FieldLabel>State</FieldLabel>
                  <Input {...field} placeholder="NY" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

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
              <Field data-invalid={fieldState.invalid} className="max-w-xs">
                <FieldLabel>Tax ID</FieldLabel>
                <Input {...field} placeholder="Tax ID" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Button type="submit" className="mt-2 w-full" disabled={isPending}>
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Create Brand Account
          </Button>
        </FieldGroup>
      </Card>
    </form>
  );
}
