"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminAddCreatorAction } from "@/features/creators/actions";
import {
  type AddCreatorInput,
  addCreatorSchema,
} from "@/features/creators/schema";

export function AddCreatorDialog() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(searchParams.get("new") === "1");

  const form = useForm<AddCreatorInput>({
    resolver: zodResolver(addCreatorSchema),
    defaultValues: { email: "" },
    mode: "onSubmit",
  });

  const { execute, isPending } = useAction(adminAddCreatorAction, {
    onSuccess: ({ data }) => {
      router.push(`/admin/creators/${data.orgId}`);
    },
    onError: ({ error }) => {
      const emailError = error.validationErrors?.email?._errors?.[0];
      if (emailError) {
        form.setError("email", { message: emailError });
        return;
      }
      toast.error(error.serverError ?? "Failed to add creator");
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus data-icon="inline-start" />
          Add creator
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add creator</DialogTitle>
          <DialogDescription>
            They get an email to set a password and finish onboarding.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit((values) => execute(values))}
          noValidate
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="email"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="add-creator-email">Email</FieldLabel>
                  <Input
                    {...field}
                    id="add-creator-email"
                    type="email"
                    placeholder="creator@example.com"
                    autoFocus
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter className="mt-6">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Send invite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
