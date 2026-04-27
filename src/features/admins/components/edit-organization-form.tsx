"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { adminUpdateOrganizationAction } from "@/features/admins/actions";

const schema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

type FormValues = z.infer<typeof schema>;

interface EditOrganizationFormProps {
  initialData: {
    id: string;
    name: string;
    slug: string;
    type: string;
  };
}

export function EditOrganizationForm({
  initialData,
}: EditOrganizationFormProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      id: initialData.id,
      name: initialData.name,
      slug: initialData.slug,
    },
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

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    await updateOrg(values);
  }

  const typeName =
    initialData.type.charAt(0).toUpperCase() + initialData.type.slice(1);

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <SectionShell
        title="Details"
        description={`Update ${initialData.type} name and slug.`}
        action={
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || !isDirty}
            className="px-4"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Save details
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
                    <Input {...field} placeholder={`${typeName} name`} />
                    <p className="text-xs text-muted-foreground">
                      Visible to members and on shared documents.
                    </p>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="slug"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Slug</FieldLabel>
                    <Input
                      {...field}
                      placeholder="organization-slug"
                      className="font-mono text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      Used in URLs. Lowercase, hyphens only.
                    </p>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </FieldSet>
      </SectionShell>
    </form>
  );
}

