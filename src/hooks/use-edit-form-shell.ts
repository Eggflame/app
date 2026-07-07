"use client";

import { useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

interface UseEditFormShellOptions<T extends FieldValues> {
  form: UseFormReturn<T>;
  /** Snapshot the form reverts to on discard (the last saved values). */
  defaultValues: T;
  /**
   * Persists the change. Receives the submitted values and the dirty-field map
   * so callers can dispatch only the sections that actually changed.
   */
  save: (
    values: T,
    dirtyFields: UseFormReturn<T>["formState"]["dirtyFields"],
  ) => Promise<void>;
}

/**
 * Drives an in-place edit form rendered with `<FormShell>`: owns submit state,
 * guards navigation while dirty, and on a successful save resets the form to
 * the saved values and toasts. Create forms that navigate away on success
 * should not use this.
 */
export function useEditFormShell<T extends FieldValues>({
  form,
  defaultValues,
  save,
}: UseEditFormShellOptions<T>) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isDirty, isValid, dirtyFields } = form.formState;

  useDirtyGuard(isDirty);

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!isDirty) return;
    setIsSubmitting(true);
    try {
      await save(values, dirtyFields);
      form.reset(values);
      toast.success("Changes saved");
    } finally {
      setIsSubmitting(false);
    }
  });

  return {
    isSubmitting,
    handleSubmit,
    formShellProps: {
      isDirty,
      onDiscard: () => form.reset(defaultValues),
      discardDisabled: !isDirty || isSubmitting,
      submitDisabled: !isDirty || !isValid || isSubmitting,
      submitPending: isSubmitting,
    },
  };
}
