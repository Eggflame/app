"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { adminUpdateOrganizationAction } from "@/actions/admin/organizations";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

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
  backPath: string;
}

export function EditOrganizationForm({
  initialData,
  backPath,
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

  const { execute, status } = useAction(adminUpdateOrganizationAction, {
    onSuccess: () => {
      toast.success("Organization updated successfully");
      router.push(backPath);
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to update organization");
    },
  });

  function onSubmit(values: FormValues) {
    execute(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl">
      <FieldSet>
        <FieldGroup>
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input {...field} placeholder="Organization name" />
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
                  <Input {...field} placeholder="organization-slug" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={status === "executing"}>
              {status === "executing" ? "Saving..." : "Save Changes"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(backPath)}
            >
              Cancel
            </Button>
          </div>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
