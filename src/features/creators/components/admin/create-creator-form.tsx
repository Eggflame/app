"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateCreatorAction } from "@/features/organizations/actions";
import {
  type CreateCreatorInput,
  createCreatorSchema,
} from "@/features/organizations/schemas";

export function CreateCreatorForm() {
  const router = useRouter();
  const form = useForm<CreateCreatorInput>({
    resolver: zodResolver(createCreatorSchema),
    defaultValues: {
      name: "",
      slug: "",
      ownerEmail: "",
      ownerName: "",
      platformMetadata: [],
    },
  });

  const { execute, status } = useAction(adminCreateCreatorAction, {
    onSuccess: () => {
      toast.success("Creator created successfully");
      router.push("/admin/creators");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create creator");
    },
  });

  function onSubmit(values: CreateCreatorInput) {
    execute(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <FieldSet>
        <FieldGroup>
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input
                    {...field}
                    placeholder="Creator Name"
                    onChange={(e) => {
                      field.onChange(e);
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
                  <Input {...field} placeholder="creator-name" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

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

          <Button
            type="submit"
            disabled={status === "executing"}
            className="w-fit"
            size="lg"
          >
            {status === "executing" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              "Add Creator"
            )}
          </Button>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
