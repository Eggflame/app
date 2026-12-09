"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminUpdateUserAction } from "@/features/auth/actions";
import { updateUserSchema } from "@/features/auth/schema";
import { whenSucceeded } from "@/lib/when-succeeded";

type FormValues = z.infer<typeof updateUserSchema>;

interface EditUserDialogProps {
  user: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  emailLocked?: boolean;
}

export function EditUserDialog({
  user,
  open,
  onOpenChange,
  emailLocked = false,
}: EditUserDialogProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      userId: user?.id ?? "",
      name: user?.name ?? "",
      email: user?.email ?? "",
    },
  });

  useEffect(() => {
    if (user) {
      form.reset({
        userId: user.id,
        name: user.name ?? "",
        email: user.email,
      });
    }
  }, [user, form]);

  const { executeAsync: updateUser, isPending: isSaving } = useAction(
    adminUpdateUserAction,
    {
      onSuccess: () => onOpenChange(false),
      onError: ({ error }) => {
        const emailError = error.validationErrors?.email?._errors?.[0];
        if (emailError) {
          form.setError("email", { message: emailError });
          return;
        }
        toast.error(error.serverError ?? "Failed to update user");
      },
    },
  );

  function onSubmit(values: FormValues) {
    void whenSucceeded(updateUser(values), () => toast.success("User updated"));
  }

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>
            Update the name and email for this user.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
          noValidate
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="edit-user-name">Name</FieldLabel>
                  <Input
                    {...field}
                    id="edit-user-name"
                    placeholder="Full name"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="email"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="edit-user-email">Email</FieldLabel>
                  <Input
                    {...field}
                    id="edit-user-email"
                    type="email"
                    placeholder="name@example.com"
                    disabled={emailLocked}
                  />
                  {emailLocked && (
                    <p className="text-xs text-muted-foreground">
                      Locked once a payment account exists.
                    </p>
                  )}
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isSaving} className="px-4">
              {isSaving && <SpinnerIcon className="size-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
