"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCreateOrganizationAction } from "@/features/organizations/actions/admin";

const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

type CreateOrganizationValues = z.infer<typeof createOrganizationSchema>;

export function CreateOrganizationForm() {
  const router = useRouter();
  const form = useForm<CreateOrganizationValues>({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: {
      name: "",
      slug: "",
      type: "brand",
      ownerEmail: "",
      ownerName: "",
    },
  });

  const { execute, status } = useAction(adminCreateOrganizationAction, {
    onSuccess: () => {
      toast.success("Organization created successfully");
      router.push(`/admin/${form.watch("type")}s`);
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to create organization");
    },
  });

  function onSubmit(values: CreateOrganizationValues) {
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
                  <FieldLabel>Organization Name</FieldLabel>
                  <Input
                    {...field}
                    placeholder="Acme Corp"
                    onChange={(e) => {
                      field.onChange(e);
                      // Auto-generate slug
                      const slug = e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/(^-|-$)+/g, "");
                      form.setValue("slug", slug);
                    }}
                  />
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
                  <Input {...field} placeholder="acme-corp" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <Controller
            control={form.control}
            name="type"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Type</FieldLabel>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="brand">Brand</SelectItem>
                    <SelectItem value="creator">Creator</SelectItem>
                  </SelectContent>
                </Select>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="ownerName"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Owner Name</FieldLabel>
                  <Input {...field} placeholder="John Doe" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="ownerEmail"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Owner Email</FieldLabel>
                  <Input {...field} placeholder="john@example.com" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <Button type="submit" disabled={status === "executing"}>
            {status === "executing" ? "Creating..." : "Create Organization"}
          </Button>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
