"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useId } from "react";
import { type FieldPath, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changePasswordAction } from "@/features/auth/actions/change-password";
import {
  type ChangePasswordInput,
  changePasswordSchema,
} from "@/features/auth/schema";

const EMPTY: ChangePasswordInput = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

export function PasswordForm() {
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY,
  });
  const { executeAsync, isPending } = useAction(changePasswordAction);

  const submit = form.handleSubmit(async (values) => {
    const result = await executeAsync(values);
    if (result?.serverError) {
      form.setError("currentPassword", { message: result.serverError });
      return;
    }
    form.reset(EMPTY);
    toast.success("Password changed");
  });

  return (
    <form onSubmit={submit} className="flex max-w-sm flex-col gap-4">
      <PasswordField
        form={form}
        name="currentPassword"
        label="Current password"
        autoComplete="current-password"
      />
      <PasswordField
        form={form}
        name="newPassword"
        label="New password"
        autoComplete="new-password"
        hint="At least 8 characters, with an uppercase letter, a number and a special character."
      />
      <PasswordField
        form={form}
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
      />
      <Button type="submit" className="self-end" disabled={isPending}>
        {isPending && <Loader2 className="animate-spin" />}
        Change password
      </Button>
    </form>
  );
}

function PasswordField({
  form,
  name,
  label,
  autoComplete,
  hint,
}: {
  form: ReturnType<typeof useForm<ChangePasswordInput>>;
  name: FieldPath<ChangePasswordInput>;
  label: string;
  autoComplete: string;
  hint?: string;
}) {
  const id = useId();
  const error = form.formState.errors[name];

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="password"
        autoComplete={autoComplete}
        aria-invalid={Boolean(error) || undefined}
        {...form.register(name)}
      />
      {hint && !error && <FieldDescription>{hint}</FieldDescription>}
      <FieldError errors={[error]} />
    </Field>
  );
}
