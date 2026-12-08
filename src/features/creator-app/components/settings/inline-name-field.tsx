"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { NameInput } from "@/components/shared/name-input";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { updateCreatorNameAction } from "@/features/creator-app/actions/update-creator-name";
import { creatorNameSchema } from "@/features/creator-app/schema";

export function InlineNameField({ defaultValue }: { defaultValue: string }) {
  const id = useId();
  const form = useForm({
    resolver: zodResolver(creatorNameSchema),
    defaultValues: { name: defaultValue },
  });
  const { executeAsync, isPending } = useAction(updateCreatorNameAction);

  const save = form.handleSubmit(async (values) => {
    if (values.name === form.formState.defaultValues?.name) {
      form.reset({ name: values.name });
      return;
    }
    const result = await executeAsync(values);
    if (result?.data) {
      form.reset({ name: result.data.name });
      toast.success("Creator name saved");
      return;
    }
    form.setError("name", {
      message: result?.serverError ?? "Could not save. Try again.",
    });
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Controller
        control={form.control}
        name="name"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={id}>Creator name</FieldLabel>
            <NameInput
              {...field}
              id={id}
              onBlur={() => {
                field.onBlur();
                void save();
              }}
              aria-invalid={fieldState.invalid || undefined}
              endAdornment={
                isPending ? (
                  <SpinnerIcon className="size-3.5 animate-spin text-muted-foreground" />
                ) : undefined
              }
            />
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
    </form>
  );
}
