"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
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

const requestSchema = z.object({
  email: z.email("Enter a valid email address"),
});

const resetSchema = z
  .object({
    otp: z.string().length(6, "OTP must be 6 digits"),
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

type Step = "request" | "reset";

export function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const requestForm = useForm<z.infer<typeof requestSchema>>({
    resolver: zodResolver(requestSchema),
    mode: "onSubmit",
    defaultValues: { email: "" },
  });

  const resetForm = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    mode: "onSubmit",
    defaultValues: { otp: "", password: "", confirmPassword: "" },
  });

  const passwordValue = resetForm.watch("password");
  const confirmPasswordValue = resetForm.watch("confirmPassword");

  async function onRequestSubmit(data: z.infer<typeof requestSchema>) {
    setIsPending(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: data.email,
      type: "forget-password",
    });
    setIsPending(false);

    if (error) {
      toast.error(error.message || "Failed to send reset code");
      return;
    }

    setEmail(data.email);
    setStep("reset");
    toast.success("Reset code sent to your email");
  }

  async function onResetSubmit(data: z.infer<typeof resetSchema>) {
    setIsPending(true);
    const { error } = await authClient.emailOtp.resetPassword({
      email,
      otp: data.otp,
      password: data.password,
    });
    setIsPending(false);

    if (error) {
      toast.error(error.message || "Failed to reset password");
      return;
    }

    toast.success("Password reset successfully");
    router.push("/login");
  }

  if (step === "request") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Reset your password</CardTitle>
          <CardDescription>
            Enter your email address and we&apos;ll send you a verification code
            to reset your password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={requestForm.handleSubmit(onRequestSubmit)}>
            <FieldGroup>
              <Controller
                name="email"
                control={requestForm.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      {...field}
                      id="email"
                      type="email"
                      placeholder="m@example.com"
                      required
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <Field>
                <Button type="submit" className="w-full" disabled={isPending}>
                  {isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Send Reset Code
                </Button>
              </Field>
              <div className="text-center">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Back to login
                </Link>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enter your new password</CardTitle>
        <CardDescription>
          We sent a 6-digit code to <strong>{email}</strong>. Enter it below
          along with your new password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={resetForm.handleSubmit(onResetSubmit)}>
          <FieldGroup>
            <Controller
              name="otp"
              control={resetForm.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="otp-reset">Verification code</FieldLabel>
                  <InputOTP
                    maxLength={6}
                    id="otp-reset"
                    required
                    {...field}
                  >
                    <InputOTPGroup className="w-full">
                      <InputOTPSlot
                        index={0}
                        className="flex-1 h-14 text-2xl"
                      />
                      <InputOTPSlot
                        index={1}
                        className="flex-1 h-14 text-2xl"
                      />
                      <InputOTPSlot
                        index={2}
                        className="flex-1 h-14 text-2xl"
                      />
                    </InputOTPGroup>
                    <InputOTPSeparator className="mx-2" />
                    <InputOTPGroup className="w-full">
                      <InputOTPSlot
                        index={3}
                        className="flex-1 h-14 text-2xl"
                      />
                      <InputOTPSlot
                        index={4}
                        className="flex-1 h-14 text-2xl"
                      />
                      <InputOTPSlot
                        index={5}
                        className="flex-1 h-14 text-2xl"
                      />
                    </InputOTPGroup>
                  </InputOTP>
                  <FieldDescription>
                    Enter the 6-digit code sent to your email address.
                  </FieldDescription>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              control={resetForm.control}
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
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </Field>
              )}
            />

            <Controller
              control={resetForm.control}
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
              <p className="text-muted-foreground mb-2 text-xs font-semibold uppercase tracking-wider">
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

            <Field>
              <Button type="submit" className="w-full" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Reset Password
              </Button>
            </Field>

            <div className="text-center">
              <button
                type="button"
                onClick={() => setStep("request")}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3 w-3" />
                Use a different email
              </button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
