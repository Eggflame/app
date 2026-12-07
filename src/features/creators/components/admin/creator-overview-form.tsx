"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
import { NameInput } from "@/components/shared/name-input";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { InternalNotesField } from "@/features/admins/components/internal-notes-field";
import {
  adminUpdateCreatorChannelsAction,
  adminUpdateCreatorSettingsAction,
} from "@/features/creators/actions";
import { safeChannelUrl } from "@/features/creators/channel-url";
import { channelEntrySchema } from "@/features/creators/schema";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";
import { ChannelRowsEditor } from "./channel-rows-editor";
import { StripeConnectSection } from "./stripe-connect-section";

const schema = z.object({
  id: z.string(),
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
  internalNotes: z.string(),
  payoutMode: z.enum(["auto", "manual"]),
  channels: z.array(channelEntrySchema),
});

type FormValues = z.infer<typeof schema>;

interface CreatorOverviewFormProps {
  organizationId: string;
  name: string;
  internalNotes: string | null;
  payoutMode: string;
  stripeAccountId: string | null;
  stripeAccountUrl: string | null;
  stripeStatus: CreatorStripeAccount | null;
  vatTreatment: VatTreatment;
  taxIdTypes: string[];
  channels: Array<{
    id: string;
    platform: ChannelPlatform;
    handle: string;
    url: string | null;
    followerCount: number | null;
  }>;
}

export function CreatorOverviewForm({
  organizationId,
  name,
  internalNotes,
  payoutMode,
  stripeAccountId,
  stripeAccountUrl,
  stripeStatus,
  vatTreatment,
  taxIdTypes,
  channels,
}: CreatorOverviewFormProps) {
  const defaultValues: FormValues = {
    id: organizationId,
    name,
    internalNotes: internalNotes ?? "",
    payoutMode: payoutMode === "auto" ? "auto" : "manual",
    channels: channels.map((c) => ({
      id: c.id,
      platform: c.platform,
      handle: c.handle,
      url: safeChannelUrl(c.url),
      followerCount: c.followerCount ?? undefined,
    })),
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });
  const [resetKey, setResetKey] = useState(0);

  const { executeAsync: updateOrg } = useAction(adminUpdateOrganizationAction, {
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update details");
    },
  });
  const { executeAsync: updateChannels } = useAction(
    adminUpdateCreatorChannelsAction,
    {
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to update channels");
      },
    },
  );
  const { executeAsync: updateSettings } = useAction(
    adminUpdateCreatorSettingsAction,
    {
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to update settings");
      },
    },
  );

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values, dirty) => {
      if (dirty.name || dirty.internalNotes) {
        await updateOrg({
          id: values.id,
          name: values.name,
          internalNotes: values.internalNotes,
        });
      }
      if (dirty.channels) {
        await updateChannels({
          organizationId: values.id,
          channels: values.channels,
        });
      }
      if (dirty.payoutMode) {
        await updateSettings({
          organizationId: values.id,
          payoutMode: values.payoutMode,
        });
      }
    },
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-10">
      <SectionShell
        title="Details"
        description="Name and notes only admins see."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="creator-name" required>
                    Creator name
                  </FieldLabel>
                  <NameInput
                    {...field}
                    id="creator-name"
                    placeholder="Creator name"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="internalNotes"
              render={({ field }) => (
                <InternalNotesField
                  value={field.value}
                  onChange={field.onChange}
                  resetKey={resetKey}
                />
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
      <SectionShell
        title="Channels & reach"
        description="Where this creator publishes content and audience size."
      >
        <ChannelRowsEditor
          control={form.control}
          name="channels"
          showFollowers
        />
      </SectionShell>
      <SectionShell
        title="Payout mode"
        description="How payouts are released after deliverables are approved."
      >
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="payoutMode"
              render={({ field }) => (
                <Field>
                  <FieldLabel required>Mode</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="max-w-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="auto">Automatic</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Automatic releases payouts as soon as a deliverable is
                    approved. Manual requires admin sign-off.
                  </p>
                </Field>
              )}
            />
          </FieldGroup>
        </FieldSet>
      </SectionShell>
      <StripeConnectSection
        stripeAccountId={stripeAccountId}
        stripeAccountUrl={stripeAccountUrl}
        stripeStatus={stripeStatus}
        vatTreatment={vatTreatment}
        taxIdTypes={taxIdTypes}
      />

      <FormShell
        {...formShellProps}
        visible={formShellProps.isDirty}
        onDiscard={() => {
          formShellProps.onDiscard();
          setResetKey((key) => key + 1);
        }}
      />
    </form>
  );
}
