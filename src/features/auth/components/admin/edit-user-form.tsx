"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminUpdateUserAction } from "@/features/auth/actions";
import { updateUserSchema } from "@/features/auth/schema";

type FormValues = z.infer<typeof updateUserSchema>;

interface EditUserFormProps {
  user: {
    id: string;
    name: string;
    email: string;
    role: string | null;
  };
}

export function EditUserForm({ user }: EditUserFormProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      userId: user.id,
      name: user.name,
      role: (user.role as "user" | "admin") || "user",
    },
  });

  const { execute, isPending } = useAction(adminUpdateUserAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      toast.success("User updated");
      router.refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update user"),
  });

  const isDirty = form.formState.isDirty;

  function onSubmit(values: FormValues) {
    if (!isDirty) return;
    execute(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <SectionShell
        title="Details"
        description="Update name and role for this user."
        action={
          <Button
            type="submit"
            disabled={isPending || !isDirty}
            className="px-4"
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            Save changes
          </Button>
        }
      >
        <FieldSet>
          <FieldGroup>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Name</FieldLabel>
                    <Input {...field} placeholder="Full name" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Field>
                <FieldLabel>Email</FieldLabel>
                <Input
                  value={user.email}
                  readOnly
                  className="font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  Managed by the auth provider — cannot be changed here.
                </p>
              </Field>
            </div>

            <Controller
              control={form.control}
              name="role"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Role</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="max-w-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Admins can access the admin panel and impersonate users.
                  </p>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
    </form>
  );
}
