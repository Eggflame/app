"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useId } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateCreatorNameAction } from "@/features/creator-app/actions/update-creator-name";
import { updateYourNameAction } from "@/features/creator-app/actions/update-your-name";
import {
  creatorNameSchema,
  yourNameSchema,
} from "@/features/creator-app/schema";

const FIELDS = {
  creatorName: {
    label: "Creator name",
    schema: creatorNameSchema,
    action: updateCreatorNameAction,
    saved: "Creator name saved",
  },
  yourName: {
    label: "Your name",
    schema: yourNameSchema,
    action: updateYourNameAction,
    saved: "Your name saved",
  },
} as const;

export function InlineNameField({
  field,
  defaultValue,
}: {
  field: keyof typeof FIELDS;
  defaultValue: string;
}) {
  const config = FIELDS[field];
  const id = useId();
  const form = useForm({
    resolver: zodResolver(config.schema),
    defaultValues: { name: defaultValue },
  });
  const { executeAsync, isPending } = useAction(config.action);

  const save = form.handleSubmit(async (values) => {
    if (values.name === form.formState.defaultValues?.name) {
      form.reset({ name: values.name });
      return;
    }
    const result = await executeAsync(values);
    if (result?.data) {
      form.reset({ name: result.data.name });
      toast.success(config.saved);
      return;
    }
    form.setError("name", {
      message: result?.serverError ?? "Could not save. Try again.",
    });
  });

  const error = form.formState.errors.name;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id}>{config.label}</FieldLabel>
        <Input
          id={id}
          {...form.register("name", { onBlur: () => void save() })}
          aria-invalid={Boolean(error) || undefined}
          endAdornment={
            isPending ? (
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
            ) : undefined
          }
        />
        <FieldError errors={[error]} />
      </Field>
    </form>
  );
}
