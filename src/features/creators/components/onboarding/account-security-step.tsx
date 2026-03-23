"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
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
import { useStepper } from "@/components/ui/stepper";
import { setAccountSecurityAction } from "@/features/creators/actions/onboarding";
import {
  type AccountSecurityData,
  accountSecuritySchema,
} from "@/features/creators/schemas/onboarding";

const PASSWORD_CHECKS = [
  { label: "At least 6 characters", test: (v: string) => v.length >= 6 },
  {
    label: "Include one uppercase letter",
    test: (v: string) => /[A-Z]/.test(v),
  },
  { label: "Include one number (0-9)", test: (p: string) => /[0-9]/.test(p) },
  {
    label: "Include one special character (!@#$)",
    test: (p: string) => /[!@#$%^&*(),.?":{}|<>]/.test(p),
  },
  {
    label: "Passwords match",
    test: (p: string, cp: string) => p.length > 0 && p === cp,
  },
] as const;

export function AccountSecurityStep({
  userHasPassword = false,
}: {
  userHasPassword?: boolean;
}) {
  const { next } = useStepper();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<AccountSecurityData>({
    resolver: zodResolver(accountSecuritySchema),
    mode: "onSubmit",
    defaultValues: { password: "", confirmPassword: "" },
    disabled: userHasPassword,
  });

  const passwordValue = form.watch("password");
  const confirmPasswordValue = form.watch("confirmPassword");

  const { executeAsync, isPending } = useAction(setAccountSecurityAction, {
    onSuccess: () => {
      next();
    },
    onError: () => {
      toast.error("Failed to secure your account.");
    },
  });

  const onSubmit = async (data: AccountSecurityData) => {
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
            <h2 className="text-xl font-bold">Welcome to Eggflame!</h2>
            <FieldDescription>
              Let&apos;s get your account secured to begin your journey.
            </FieldDescription>
          </div>

          <div>
            <h3 className="text-lg font-semibold">Create Your Password</h3>
            <FieldDescription>
              Your password must be at least 6 characters long and include a mix
              of character types for maximum security.
            </FieldDescription>
          </div>

          <Controller
            name="password"
            control={form.control}
            disabled={userHasPassword}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="password">New Password</FieldLabel>
                <div className="relative">
                  <Input
                    {...field}
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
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
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Controller
            name="confirmPassword"
            control={form.control}
            disabled={userHasPassword}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="confirmPassword">
                  Confirm Password
                </FieldLabel>
                <Input
                  {...field}
                  id="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  placeholder="Re-enter your password"
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <div>
            <p className="text-muted-foreground mb-2 text-xs font-semibold uppercase tracking-wider">
              Security Checklist
            </p>
            <div className="flex flex-col gap-2">
              {PASSWORD_CHECKS.map((check) => {
                const passed = check.test(
                  passwordValue ?? "",
                  confirmPasswordValue ?? "",
                );
                return (
                  <div
                    key={check.label}
                    className="bg-muted/50 flex items-center gap-3 rounded-md px-3 py-2"
                  >
                    <div
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                        passed
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted-foreground/20"
                      }`}
                    >
                      {passed && <Check className="size-3" />}
                    </div>
                    <span
                      className={`text-sm ${passed ? "text-foreground" : "text-muted-foreground"}`}
                    >
                      {check.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </FieldGroup>
      </Card>

      <div className="flex gap-3 justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Securing Account..." : "Continue"}
        </Button>
      </div>
    </form>
  );
}
