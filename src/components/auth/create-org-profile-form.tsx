"use client";

import { updateOrganizationProfileAction } from "@/actions/organizations";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Organization } from "@/generated/prisma/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { logger } from "better-auth";
import { useAction } from "next-safe-action/hooks";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

const baseOrganizationSchema = z.object({
  organizationId: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

const brandSchema = baseOrganizationSchema.extend({
  type: z.literal("brand"),
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

const creatorSchema = baseOrganizationSchema.extend({
  type: z.literal("creator"),
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

interface CreateOrgProfileFormProps {
  organization: Organization;
}

export function CreateOrgProfileForm({
  organization,
}: CreateOrgProfileFormProps) {
  const router = useRouter();
  const type = organization.type || "brand";

  const { executeAsync, isPending } = useAction(
    updateOrganizationProfileAction,
    {
      onSuccess: () => {
        logger.info("Profile updated successfully");
        router.push("/dashboard");
      },
      onError: ({ error }) => {
        logger.error(error.serverError || "Failed to update profile");
      },
    },
  );

  const schema = type === "creator" ? creatorSchema : brandSchema;
  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      organizationId: organization.id,
      name: organization.name,
      slug: organization.slug,
      type,
      ...(type === "brand"
        ? { website: "" }
        : { linkedin: "", youtube: "", substack: "" }),
    } as FormValues,
  });

  async function onSubmit(values: FormValues) {
    await executeAsync({
      organizationId: organization.id,
      name: values.name,
      slug: values.slug,
      type,
      ...(values as any),
    });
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
                  <Input
                    {...field}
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

            <Button type="submit" className="w-full" disabled={isPending}>
              {isPending ? "Saving..." : "Complete Setup"}
            </Button>
          </FieldGroup>
        </FieldSet>
      </form>
    </div>
  );
}
