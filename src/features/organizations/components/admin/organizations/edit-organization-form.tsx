"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminUpdateOrganizationAction } from "@/features/organizations/actions/admin";

export interface Channel {
  id: string;
  platform: string;
  handle: string | null;
  url: string | null;
}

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
  );

  const isSubmitting = orgStatus === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;

    const result = await updateOrg(values);

    if (result?.serverError || result?.validationErrors) {
      toast.error(result.serverError || "Failed to update organization");
    } else {
      form.reset(values);
      toast.success("Changes saved successfully");
      router.refresh();
    }
  }

  const typeName =
    initialData.type.charAt(0).toUpperCase() + initialData.type.slice(1);

  return (
    <Card>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>
            Update {initialData.type} name and slug.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldSet>
            <FieldGroup>
              <div className="space-y-4">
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
            </FieldGroup>
          </FieldSet>
        </CardContent>
        <CardFooter className="px-6 py-4">
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || !isDirty}
            size="sm"
          >
            {isSubmitting ? "Saving…" : "Save Changes"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
