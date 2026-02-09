"use client";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

// Base schema
const baseSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

// Brand specific schema
const brandSchema = baseSchema.extend({
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

// Creator specific schema
const creatorSchema = baseSchema.extend({
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

type Organization = {
  id: string;
  name: string;
  slug: string;
  metadata?: {
    type?: "brand" | "creator";
  };
};

interface CreateOrgProfileFormProps {
  organization: Organization;
}

export function CreateOrgProfileForm({
  organization,
}: CreateOrgProfileFormProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const type = organization.metadata?.type || "brand";

  // Dynamic schema based on type
  const schema = type === "creator" ? creatorSchema : brandSchema;
  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: organization.name,
      slug: organization.slug,
      ...(type === "brand"
        ? { website: "" }
        : { linkedin: "", youtube: "", substack: "" }),
    },
  });

  async function onSubmit(values: FormValues) {
    setIsLoading(true);

    await authClient.organization.update(
      {
        organizationId: organization.id,
        data: {
          name: values.name,
          slug: values.slug,
          metadata: {
            type,
            ...(values as any),
            onboardingComplete: true, // Mark as complete
          },
        },
      },
      {
        onSuccess: () => {
          toast.success("Profile updated successfully");
          router.refresh();
        },
        onError: (ctx) => {
          toast.error(ctx.error.message || "Failed to update profile");
        },
      },
    );

    setIsLoading(false);
  }

  return (
    <div className="w-full max-w-md mx-auto space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold">Complete Organization Profile</h1>
        <p className="text-muted-foreground mt-2">
          Tell us a bit more about your {type}.
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)}>
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Organization Name</FieldLabel>
                  <Input {...field} />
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
                  <Input {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            {type === "brand" && (
              <Controller
                control={form.control}
                name="website"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Website (Optional)</FieldLabel>
                    <Input placeholder="https://example.com" {...field} />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            )}

            {type === "creator" && (
              <>
                <Controller
                  control={form.control}
                  name="linkedin"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>LinkedIn (Optional)</FieldLabel>
                      <Input
                        placeholder="https://linkedin.com/in/..."
                        {...field}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="youtube"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>YouTube (Optional)</FieldLabel>
                      <Input
                        placeholder="https://youtube.com/@..."
                        {...field}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="substack"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Substack (Optional)</FieldLabel>
                      <Input
                        placeholder="https://....substack.com"
                        {...field}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </>
            )}

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "Saving..." : "Complete Setup"}
            </Button>
          </FieldGroup>
        </FieldSet>
      </form>
    </div>
  );
}
