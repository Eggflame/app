"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { CheckIcon, HideIcon, ShowIcon, SpinnerIcon } from "@/components/icons";
import { PageTitle } from "@/components/shared/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

const PASSWORD_CHECKS = [
  { label: "At least 8 characters", test: (v: string) => v.length >= 8 },
  {
    label: "Include one uppercase letter",
    test: (v: string) => /[A-Z]/.test(v),
  },
  { label: "Include one number", test: (p: string) => /[0-9]/.test(p) },
  {
    label: "Include one special character (. ! @ # $)",
    test: (p: string) => /[!@#$%^&*(),.?":{}|<>]/.test(p),
  },
  {
    label: "Passwords match",
    test: (p: string, cp: string) => p.length > 0 && p === cp,
  },
] as const;

const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Must include an uppercase letter")
      .regex(/[0-9]/, "Must include a number")
      .regex(/[!@#$%^&*(),.?":{}|<>]/, "Must include a special character"),
    confirmPassword: z.string(),
  })
  .check((ctx) => {
    if (ctx.value.password !== ctx.value.confirmPassword) {
      ctx.issues.push({
        code: "custom",
        input: ctx.value.confirmPassword,
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: "onSubmit",
    defaultValues: { password: "", confirmPassword: "" },
  });

  const passwordValue = form.watch("password");
  const confirmPasswordValue = form.watch("confirmPassword");

  async function onSubmit(data: ResetPasswordValues) {
    setIsPending(true);
    try {
      const { error } = await authClient.resetPassword({
        newPassword: data.password,
        token,
      });

      if (error) {
        toast.error(error.message || "Failed to reset password");
        return;
      }

      toast.success("Password reset successfully");
      router.push("/login");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Card className="w-full max-w-lg mx-auto">
      <CardHeader className="text-center">
        <PageTitle>Set your new password</PageTitle>
        <p className="text-muted-foreground mt-2">
          Your password must be at least 8 characters long and include a mix of
          character types for maximum security.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
            <Controller
              control={form.control}
              name="password"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>New Password</FieldLabel>
                  <div className="relative">
                    <Input
                      {...field}
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your new password"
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
                        <HideIcon className="size-4" />
                      ) : (
                        <ShowIcon className="size-4" />
                      )}
                    </button>
                  </div>
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="confirmPassword"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Confirm Password</FieldLabel>
                  <Input
                    {...field}
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    placeholder="Re-enter your new password"
                  />
                </Field>
              )}
            />

            <div>
              <p className="text-muted-foreground mb-2 caps">
                Security Checklist
              </p>
              <div className="flex flex-col gap-2 mb-4">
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
                        {passed && <CheckIcon className="size-3" />}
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

            <Button type="submit" className="w-full" disabled={isPending}>
              {isPending ? (
                <SpinnerIcon className="mr-2 size-4 animate-spin" />
              ) : null}
              Reset Password
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
