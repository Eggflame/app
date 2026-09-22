"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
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

type FormValues = z.infer<typeof updateUserSchema>;

interface EditUserDialogProps {
  user: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditUserDialog({
  user,
  open,
  onOpenChange,
}: EditUserDialogProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      userId: user?.id ?? "",
      name: user?.name ?? "",
    },
  });

  useEffect(() => {
    if (user) {
      form.reset({ userId: user.id, name: user.name ?? "" });
    }
  }, [user, form]);

  const { execute: updateUser, isPending: isSaving } = useAction(
    adminUpdateUserAction,
    {
      onSuccess: () => {
        toast.success("User updated");
        onOpenChange(false);
      },
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to update user"),
    },
  );

  function onSubmit(values: FormValues) {
    updateUser(values);
  }

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>Update the name for this user.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input placeholder="Full name" {...field} />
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
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isSaving} className="px-4">
              {isSaving && <Loader2 className="size-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
