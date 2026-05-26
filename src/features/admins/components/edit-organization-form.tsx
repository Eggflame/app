"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

const schema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
});

type FormValues = z.infer<typeof schema>;

interface EditOrganizationFormProps {
  initialData: {
    id: string;
    name: string;
    type: string;
  };
}

export function EditOrganizationForm({
  initialData,
}: EditOrganizationFormProps) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const defaultValues: FormValues = {
    id: initialData.id,
    name: initialData.name,
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });

  const { executeAsync: updateOrg, status: orgStatus } = useAction(
    adminUpdateOrganizationAction,
    {
      onSuccess: ({ data }) => {
        form.reset(data);
        toast.success("Changes saved successfully");
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to update organization");
      },
    },
  );

  const isSubmitting = orgStatus === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  useDirtyGuard(isDirty);

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    await updateOrg(values);
  }

  function handleDiscard() {
    form.reset(defaultValues);
    setDiscardOpen(false);
  }

  const typeName =
    initialData.type.charAt(0).toUpperCase() + initialData.type.slice(1);

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="pb-32">
      <SectionShell
        title="Details"
        description={`Update ${initialData.type} name.`}
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input {...field} placeholder={`${typeName} name`} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>

      <StickyFooter>
        <StickyFooterStatus
          message={isDirty ? "You have unsaved changes" : "No unsaved changes"}
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDiscardOpen(true)}
            disabled={!isDirty || isSubmitting}
          >
            Discard
          </Button>
          <Button type="submit" disabled={!isDirty || !isValid || isSubmitting}>
            {isSubmitting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </StickyFooter>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This will revert the form to
              the last saved state.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
