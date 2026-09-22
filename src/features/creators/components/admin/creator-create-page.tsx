"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
import { CountryCombobox } from "@/components/ui/country-combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateCreatorAction } from "@/features/creators/actions";
import {
  type CreateCreatorInput,
  createCreatorSchema,
} from "@/features/creators/schema";
import { STRIPE_CONNECT_COUNTRY_OPTIONS } from "@/features/creators/stripe-supported-countries";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { ChannelRowsEditor } from "./channel-rows-editor";

type FormValues = CreateCreatorInput;

function emptyDefaults(): FormValues {
  return {
    name: "",
    ownerName: "",
    ownerEmail: "",
    country: "" as FormValues["country"],
    channels: [{ platform: "youtube", handle: "" }],
    internalNotes: "",
  };
}

export function CreatorCreatePage() {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(createCreatorSchema),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });

  const hasSubmittedRef = React.useRef(false);
  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const { execute, status } = useAction(adminCreateCreatorAction, {
    onSuccess: ({ data }) => {
      hasSubmittedRef.current = true;
      toast.success("Creator created");
      router.push(
        data?.orgId ? `/admin/creators/${data.orgId}` : "/admin/creators",
      );
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create creator");
    },
  });

  const isPending = status === "executing";
  const values = form.watch();
  const parsed = createCreatorSchema.safeParse(values);
  const isValid = parsed.success;
  const missingCount = parsed.success ? 0 : parsed.error.issues.length;
  const readinessMessage = isValid
    ? "Ready to create"
    : `Fill in ${missingCount} required field${missingCount === 1 ? "" : "s"} to create`;

  function onSubmit(v: FormValues) {
    execute(v);
  }

  return (
    <div className="pb-32">
      <Link
        href="/admin/creators"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Creators
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-10">
        <header className="space-y-1">
          <h1 className="font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold leading-[1.1] tracking-[-0.03em]">
            New creator
          </h1>
          <p className="text-xs text-muted-foreground">Draft until created</p>
        </header>

        <SectionShell
          title="Identity"
          description="Creator name and primary contact."
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="name" required>
                    Creator name
                  </FieldLabel>
                  <Input
                    id="name"
                    {...field}
                    placeholder="e.g. Jane Doe"
                    aria-invalid={fieldState.invalid || undefined}
                    onBlur={(e) => {
                      field.onBlur();
                      // Auto-fill owner name with creator name if still empty.
                      const current = form.getValues("ownerName");
                      if (!current && e.target.value.trim().length >= 2) {
                        form.setValue("ownerName", e.target.value, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      }
                    }}
                  />
                  {fieldState.error?.message ? (
                    <FieldError>{fieldState.error.message}</FieldError>
                  ) : null}
                </Field>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="ownerName"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="ownerName" required>
                      Owner name
                    </FieldLabel>
                    <Input
                      id="ownerName"
                      {...field}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : (
                      <FieldDescription>
                        Defaults to creator name.
                      </FieldDescription>
                    )}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="ownerEmail"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="ownerEmail" required>
                      Owner email
                    </FieldLabel>
                    <Input
                      id="ownerEmail"
                      type="email"
                      {...field}
                      aria-invalid={fieldState.invalid || undefined}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Stripe account"
          description="Used to send payouts and issue self-billed invoices."
        >
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="country"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel required>Country</FieldLabel>
                    <CountryCombobox
                      value={field.value}
                      onChange={field.onChange}
                      items={STRIPE_CONNECT_COUNTRY_OPTIONS}
                      invalid={fieldState.invalid}
                    />
                    {fieldState.error?.message ? (
                      <FieldError>{fieldState.error.message}</FieldError>
                    ) : (
                      <FieldDescription>
                        Can&apos;t be changed after the Stripe account is
                        created.
                      </FieldDescription>
                    )}
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </SectionShell>

        <SectionShell
          title="Channels"
          description="At least one channel is required. Follower counts are pulled later via API."
        >
          <ChannelRowsEditor control={form.control} name="channels" />
        </SectionShell>

        <SectionShell title="Internal notes">
          <Controller
            control={form.control}
            name="internalNotes"
            render={({ field }) => (
              <Field>
                <RichTextEditor
                  defaultMarkdown={field.value ?? ""}
                  onMarkdownChange={field.onChange}
                  placeholder="Notes for the team. Never shown to brands or creators."
                />
              </Field>
            )}
          />
        </SectionShell>

        <FormShell
          statusMessage={readinessMessage}
          isDirty={form.formState.isDirty}
          discardTitle="Discard this creator?"
          discardDescription="Your changes haven't been saved. This can't be undone."
          onDiscard={() => router.push("/admin/creators")}
          submitLabel="Create creator"
          submitDisabled={!isValid || isPending}
          submitPending={isPending}
        />
      </form>
    </div>
  );
}
