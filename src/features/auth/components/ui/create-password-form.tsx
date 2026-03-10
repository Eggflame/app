"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { logger } from "better-auth";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setPasswordAction } from "@/features/auth/actions/user";

const createPasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type CreatePasswordValues = z.infer<typeof createPasswordSchema>;

export function CreatePasswordForm() {
  const router = useRouter();

  const { executeAsync, isPending } = useAction(setPasswordAction, {
    onSuccess: () => {
      logger.info("Password set successfully");
      router.push("/onboarding/organization");
    },
    onError: ({ error }) => {
      logger.error(
        error.serverError || "Something went wrong setting password",
      );
    },
  });

  const form = useForm<CreatePasswordValues>({
    resolver: zodResolver(createPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: CreatePasswordValues) {
    await executeAsync(values);
  }

  return (
    <div className="w-full max-w-md mx-auto space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold">Set your password</h1>
        <p className="text-muted-foreground mt-2">
          Please set a password to secure your account.
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)}>
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="password"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Password</FieldLabel>
                  <Input type="password" placeholder="********" {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="confirmPassword"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Confirm Password</FieldLabel>
                  <Input type="password" placeholder="********" {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Button type="submit" className="w-full" disabled={isPending}>
              {isPending ? "Setting password..." : "Set Password"}
            </Button>
          </FieldGroup>
        </FieldSet>
      </form>
    </div>
  );
}
