"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { PageTitle } from "@/components/shared/page-title";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { requestPasswordResetAction } from "@/features/auth/actions";

const requestSchema = z.object({
  email: z.email("Enter a valid email address"),
});

export function ForgotPasswordForm() {
  const [submitted, setSubmitted] = useState(false);

  const { execute, isPending } = useAction(requestPasswordResetAction, {
    onSuccess: () => {
      setSubmitted(true);
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to send reset link");
    },
  });

  const requestForm = useForm<z.infer<typeof requestSchema>>({
    resolver: zodResolver(requestSchema),
    mode: "onSubmit",
    defaultValues: { email: "" },
  });

  function onSubmit(data: z.infer<typeof requestSchema>) {
    execute({ email: data.email });
  }

  if (submitted) {
    return (
      <Card>
        <CardHeader>
          <PageTitle>Check your email</PageTitle>
          <CardDescription>
            If an account exists with that email address, we sent a link to
            reset your password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            <div className="bg-muted/50 flex items-center gap-3 rounded-md p-3">
              <div className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full">
                <Check className="size-3" />
              </div>
              <span className="text-sm">Reset link sent</span>
            </div>
            <div className="text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="size-3" />
                Back to login
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <PageTitle>Reset your password</PageTitle>
        <CardDescription>
          Enter your email address and we&apos;ll send you a link to reset your
          password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={requestForm.handleSubmit(onSubmit)}>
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
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : null}
                Send Reset Link
              </Button>
            </Field>
            <div className="text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="size-3" />
                Back to login
              </Link>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
