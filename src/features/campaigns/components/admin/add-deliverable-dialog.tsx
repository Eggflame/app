"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { cloneElement, isValidElement, useEffect, useRef, useState } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  PanelDialog,
  PanelDialogBody,
  PanelDialogClose,
  PanelDialogFooter,
  PanelDialogHeader,
} from "@/components/shared/panel-dialog";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { adminCreateDeliverableAction } from "@/features/campaigns/actions";

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  creatorId: z.string().min(1, "Creator is required"),
  dueDate: z.coerce.date().optional(),
  amount: z.number().optional(),
  status: z
    .enum([
      "pending",
      "draft",
      "submitted",
      "revision",
      "approved",
      "published",
    ])
    .optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface AddDeliverableDialogProps {
  campaignId: string;
  creators: { id: string; name: string }[];
  children: React.ReactNode;
}

export function AddDeliverableDialog({
  campaignId,
  creators,
  children,
}: AddDeliverableDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema) as Resolver<FormValues>,
    defaultValues: {
      title: "",
      description: "",
      creatorId: "",
      dueDate: undefined,
      amount: undefined,
      status: "pending",
    },
  });

  const { executeAsync, isPending } = useAction(adminCreateDeliverableAction, {
    onSuccess: () => {
      toast.success("Deliverable created");
      form.reset();
      setOpen(false);
      router.refresh();
    },
    onError: () => {
      toast.error("Failed to create deliverable");
    },
  });

  useEffect(() => {
    if (open) {
      setTimeout(() => titleInputRef.current?.focus(), 100);
    }
  }, [open]);

  async function onSubmit(values: FormValues) {
    await executeAsync({
      creatorId: values.creatorId,
      title: values.title,
      description: values.description,
      campaignId,
      dueDate: values.dueDate,
      amount: values.amount,
      status: values.status,
    });
  }

  const trigger = isValidElement(children)
    ? cloneElement(children as React.ReactElement<{ onClick?: () => void }>, {
        onClick: () => setOpen(true),
      })
    : children;

  return (
    <>
      {trigger}
      <PanelDialog open={open} onOpenChange={setOpen}>
        <PanelDialogHeader title="New Deliverable" showFullscreen={false} />
        <PanelDialogBody>
          <div className="space-y-4">
            <Controller
              control={form.control}
              name="title"
              render={({ field, fieldState }) => (
                <div className="pb-3 border-b">
                  <input
                    {...field}
                    ref={(e) => {
                      field.ref(e);
                      titleInputRef.current = e;
                    }}
                    placeholder="e.g. LinkedIn Post"
                    className="w-full bg-transparent text-xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/40 outline-none"
                  />
                  <FieldError errors={[fieldState.error]} />
                </div>
              )}
            />

            <Controller
              control={form.control}
              name="description"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="gap-1.5">
                  <FieldLabel className="text-xs text-muted-foreground">
                    Description
                  </FieldLabel>
                  <Textarea
                    placeholder="Instructions or notes..."
                    className="text-sm min-h-[60px]"
                    {...field}
                    value={field.value || ""}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <div className="grid grid-cols-2 gap-3">
              <Controller
                control={form.control}
                name="creatorId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Creator
                    </FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="h-8 w-full text-sm">
                        <SelectValue placeholder="Select creator" />
                      </SelectTrigger>
                      <SelectContent>
                        {creators.map((creator) => (
                          <SelectItem key={creator.id} value={creator.id}>
                            {creator.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="status"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Status
                    </FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="h-8 w-full text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="draft">Draft</SelectItem>
                        <SelectItem value="submitted">Submitted</SelectItem>
                        <SelectItem value="revision">Revision</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="published">Published</SelectItem>
                      </SelectContent>
                    </Select>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Controller
                control={form.control}
                name="dueDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Due Date
                    </FieldLabel>
                    <DatePickerInput
                      value={
                        field.value instanceof Date
                          ? field.value.toISOString().split("T")[0]
                          : field.value || ""
                      }
                      onChange={(iso) => {
                        field.onChange(
                          iso ? new Date(`${iso}T00:00:00`) : undefined,
                        );
                      }}
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="amount"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Amount (€)
                    </FieldLabel>
                    <Input
                      type="number"
                      placeholder="0"
                      className="h-8 text-sm"
                      value={field.value ?? ""}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === ""
                            ? undefined
                            : e.target.valueAsNumber,
                        )
                      }
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </div>
        </PanelDialogBody>
        <PanelDialogFooter>
          <PanelDialogClose disabled={isPending} />
          <Button
            size="sm"
            onClick={form.handleSubmit(onSubmit)}
            disabled={isPending}
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            Create Deliverable
          </Button>
        </PanelDialogFooter>
      </PanelDialog>
    </>
  );
}
