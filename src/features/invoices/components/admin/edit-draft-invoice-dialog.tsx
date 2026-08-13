"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker";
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
import { adminUpdateDraftInvoiceAction } from "@/features/invoices/actions";

const formSchema = z.object({
  description: z.string().min(1, "Description is required"),
  dueDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Valid date is required"),
});

type FormValues = z.infer<typeof formSchema>;

interface EditDraftInvoiceDialogProps {
  invoiceId: string;
  description: string | null;
  dueDate: Date | null;
  children: React.ReactNode;
}

export function EditDraftInvoiceDialog({
  invoiceId,
  description,
  dueDate,
  children,
}: EditDraftInvoiceDialogProps) {
  const [open, setOpen] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      description: description ?? "",
      dueDate: dueDate ? dueDate.toISOString().split("T")[0] : "",
    },
  });

  const { execute, isPending } = useAction(adminUpdateDraftInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice updated");
      setOpen(false);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update invoice"),
  });

  function onSubmit(values: FormValues) {
    execute({ invoiceId, ...values });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit draft invoice</DialogTitle>
          <DialogDescription>
            Update the description and due date. Editing ends once the invoice
            is finalized.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="description"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Description</FieldLabel>
                  <Input placeholder="Invoice description" {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="dueDate"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Due date</FieldLabel>
                  <DatePickerInput
                    value={field.value}
                    onChange={field.onChange}
                  />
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
            <Button type="submit" disabled={isPending} className="px-4">
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
