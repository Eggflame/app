"use client";

import { useImperativeHandle, forwardRef, useRef, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Mail, User } from "lucide-react";
import {
  createCreatorSchema,
  type CreateCreatorInput,
} from "@/features/organizations/schema";
import { adminCreateCreatorAction } from "@/features/organizations/actions";
import { Input } from "@/components/ui/input";
import { Field, FieldError } from "@/components/ui/field";

interface CreateCreatorModalContentProps {
  onSuccess?: () => void;
  createMore?: boolean;
}

export const CreateCreatorModalContent = forwardRef(
  ({ onSuccess, createMore }: CreateCreatorModalContentProps, ref) => {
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
        if (createMore) {
          form.reset();
          nameInputRef.current?.focus();
        } else {
          onSuccess?.();
          router.refresh();
        }
      },
      onError: (error) => {
        toast.error(error.error.serverError || "Failed to create creator");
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
      <div className="space-y-6">
        {/* Name Input */}
        <div className="space-y-1">
          <input
            {...form.register("name")}
            placeholder="Creator name"
            ref={(e) => {
              form.register("name").ref(e);
              nameInputRef.current = e;
            }}
            className="w-full bg-transparent text-2xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/50 outline-none"
            onChange={(e) => {
              form.register("name").onChange(e);
              const slug = e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/(^-|-$)+/g, "");
              form.setValue("slug", slug, { shouldValidate: true });
            }}
          />
          <FieldError errors={[form.formState.errors.name]} />
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Mail className="size-3" />
              <span>OWNER EMAIL</span>
            </div>
            <Input
              {...form.register("ownerEmail")}
              placeholder="jane@example.com"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.ownerEmail]} />
          </Field>

          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <User className="size-3" />
              <span>OWNER NAME</span>
            </div>
            <Input
              {...form.register("ownerName")}
              placeholder="Jane Doe"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.ownerName]} />
          </Field>
        </div>

        {/* Slug (Optional visible but compact) */}
        <Field>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
            <span>SLUG</span>
          </div>
          <Input
            {...form.register("slug")}
            placeholder="creator-slug"
            className="h-8 text-sm font-mono bg-muted/20"
          />
          <FieldError errors={[form.formState.errors.slug]} />
        </Field>
      </div>
    );
  }
);

CreateCreatorModalContent.displayName = "CreateCreatorModalContent";
