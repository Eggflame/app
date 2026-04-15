"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setPasswordAction } from "@/features/auth/actions";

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

const createPasswordSchema = z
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

type CreatePasswordValues = z.infer<typeof createPasswordSchema>;

export function CreatePasswordForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);

  const { executeAsync, isPending } = useAction(setPasswordAction, {
    onSuccess: () => {
      toast.success("Password set successfully");
      router.push("/dashboard");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Something went wrong setting password");
    },
  });

  const form = useForm<CreatePasswordValues>({
    resolver: zodResolver(createPasswordSchema),
    mode: "onSubmit",
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const passwordValue = form.watch("password");
  const confirmPasswordValue = form.watch("confirmPassword");

  async function onSubmit(values: CreatePasswordValues) {
    await executeAsync(values);
  }

  return (
    <Card className="w-full max-w-lg mx-auto space-y-6">
      <CardHeader className="text-center">
        <h1 className="text-2xl font-bold">Set your password</h1>
        <p className="text-muted-foreground mt-2">
          Your password must be at least 8 characters long and include a mix of
          character types for maximum security.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="password"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Password</FieldLabel>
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
                      placeholder="Re-enter your password"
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

              <Button type="submit" className="w-full" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Set Password
              </Button>
            </FieldGroup>
          </FieldSet>
        </form>
      </CardContent>
    </Card>
  );
}
