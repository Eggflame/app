"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useId } from "react";
import {
  type Control,
  Controller,
  type FieldPath,
  useForm,
} from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changeAccountPasswordAction } from "@/features/account/actions/change-password";
import { updateAccountNameAction } from "@/features/account/actions/update-name";
import {
  type AccountNameInput,
  accountNameSchema,
  type ChangePasswordInput,
  changePasswordSchema,
} from "@/features/account/schema";
import { whenSucceeded } from "@/lib/when-succeeded";

const EMPTY_PASSWORD: ChangePasswordInput = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

export function AccountSettings({ userName }: { userName: string }) {
  return (
    <div className="flex max-w-sm flex-col gap-6">
      <AccountNameForm defaultName={userName} />
      <AccountPasswordForm />
    </div>
  );
}

function AccountNameForm({ defaultName }: { defaultName: string }) {
  const id = useId();
  const form = useForm<AccountNameInput>({
    resolver: zodResolver(accountNameSchema),
    defaultValues: { name: defaultName },
    mode: "onBlur",
  });

  const { executeAsync, isPending } = useAction(updateAccountNameAction, {
    onSuccess: ({ data }) => {
      if (data) form.reset({ name: data.name });
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not save your name");
    },
  });

  async function onSubmit(values: AccountNameInput) {
    await whenSucceeded(executeAsync(values), () =>
      toast.success("Name saved"),
    );
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-4"
    >
      <FieldSet>
        <FieldGroup>
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor={id}>Your name</FieldLabel>
                <Input
                  {...field}
                  id={id}
                  autoComplete="name"
                  aria-invalid={fieldState.invalid || undefined}
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </FieldGroup>
      </FieldSet>
      <div>
        <Button type="submit" variant="outline" disabled={isPending}>
          {isPending && <SpinnerIcon className="size-4 animate-spin" />}
          Save name
        </Button>
      </div>
    </form>
  );
}

function AccountPasswordForm() {
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY_PASSWORD,
    mode: "onBlur",
  });

  const { executeAsync, isPending } = useAction(changeAccountPasswordAction, {
    onSuccess: () => {
      form.reset(EMPTY_PASSWORD);
    },
    onError: ({ error }) => {
      const message = error.validationErrors?.currentPassword?._errors?.[0];
      if (message) {
        form.setError("currentPassword", { message }, { shouldFocus: true });
        return;
      }
      toast.error(error.serverError ?? "Failed to change password");
    },
  });

  async function onSubmit(values: ChangePasswordInput) {
    await whenSucceeded(executeAsync(values), () =>
      toast.success("Password changed"),
    );
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-4"
    >
      <FieldSet>
        <FieldGroup>
          <PasswordField
            control={form.control}
            name="currentPassword"
            label="Current password"
            autoComplete="current-password"
          />
          <PasswordField
            control={form.control}
            name="newPassword"
            label="New password"
            autoComplete="new-password"
            hint="At least 8 characters, with an uppercase letter, a number and a special character."
          />
          <PasswordField
            control={form.control}
            name="confirmPassword"
            label="Confirm new password"
            autoComplete="new-password"
          />
        </FieldGroup>
      </FieldSet>
      <div>
        <Button type="submit" variant="outline" disabled={isPending}>
          {isPending && <SpinnerIcon className="size-4 animate-spin" />}
          Change password
        </Button>
      </div>
    </form>
  );
}

function PasswordField({
  control,
  name,
  label,
  autoComplete,
  hint,
}: {
  control: Control<ChangePasswordInput>;
  name: FieldPath<ChangePasswordInput>;
  label: string;
  autoComplete: string;
  hint?: string;
}) {
  const id = useId();

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid || undefined}>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            {...field}
            id={id}
            type="password"
            autoComplete={autoComplete}
            aria-invalid={fieldState.invalid || undefined}
          />
          {hint && !fieldState.error && (
            <FieldDescription>{hint}</FieldDescription>
          )}
          <FieldError errors={[fieldState.error]} />
        </Field>
      )}
    />
  );
}
