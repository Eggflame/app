"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateCreatorAction } from "@/features/organizations/actions";
import {
  type CreateCreatorInput,
  createCreatorSchema,
} from "@/features/organizations/schemas";

interface CreateCreatorModalContentProps {
  onSuccess?: () => void;
}

export const CreateCreatorModalContent = forwardRef(
  ({ onSuccess }: CreateCreatorModalContentProps, ref) => {
    const router = useRouter();
    const nameInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<CreateCreatorInput>({
      resolver: zodResolver(createCreatorSchema),
      defaultValues: {
        name: "",
        slug: "",
        ownerEmail: "",
        ownerName: "",
      },
    });

    const { execute, status } = useAction(adminCreateCreatorAction, {
      onSuccess: () => {
        toast.success("Creator created successfully");
        onSuccess?.();
        router.refresh();
      },
      onError: () => {
        toast.error("Failed to create creator");
      },
    });

    useEffect(() => {
      nameInputRef.current?.focus();
    }, []);

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit((values) => execute(values))(),
      isPending: status === "executing",
    }));

    return (
      <div className="space-y-4">
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <div className="pb-3 border-b">
              <input
                {...field}
                ref={(e) => {
                  field.ref(e);
                  nameInputRef.current = e;
                }}
                placeholder="Creator name"
                className="w-full bg-transparent text-xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/40 outline-none"
                onChange={(e) => {
                  field.onChange(e);
                  const slug = e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/(^-|-$)+/g, "");
                  form.setValue("slug", slug, { shouldValidate: true });
                }}
              />
              <FieldError errors={[fieldState.error]} />
            </div>
          )}
        />

        <div className="grid grid-cols-2 gap-3">
          <Controller
            name="ownerEmail"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Email
                </FieldLabel>
                <Input
                  {...field}
                  type="email"
                  placeholder="jane@example.com"
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="ownerName"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Owner
                </FieldLabel>
                <Input
                  {...field}
                  placeholder="Jane Doe"
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </div>

        <Controller
          name="slug"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Slug
              </FieldLabel>
              <Input
                {...field}
                placeholder="creator-slug"
                className="h-8 text-sm font-mono"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
      </div>
    );
  },
);

CreateCreatorModalContent.displayName = "CreateCreatorModalContent";
