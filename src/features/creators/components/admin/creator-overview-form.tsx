"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
import { CountryCombobox } from "@/components/ui/country-combobox";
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
import { Separator } from "@/components/ui/separator";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { InternalNotesField } from "@/features/admins/components/internal-notes-field";
import {
  adminUpdateCreatorChannelsAction,
  adminUpdateCreatorSettingsAction,
} from "@/features/creators/actions";
import { channelEntrySchema } from "@/features/creators/schema";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import {
  STRIPE_CONNECT_COUNTRY_CODES,
  STRIPE_CONNECT_COUNTRY_OPTIONS,
} from "@/features/creators/stripe-supported-countries";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { ChannelRowsEditor } from "./channel-rows-editor";
import { StripeConnectSection } from "./stripe-connect-section";

const schema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  ownerName: z.string().trim().max(100),
  taxCountry: z.enum(STRIPE_CONNECT_COUNTRY_CODES).or(z.literal("")),
  internalNotes: z.string(),
  payoutMode: z.enum(["auto", "manual"]),
  channels: z.array(channelEntrySchema),
});

type FormValues = z.infer<typeof schema>;

function isSupportedCountry(
  value: string | null,
): value is (typeof STRIPE_CONNECT_COUNTRY_CODES)[number] {
  return (
    !!value &&
    (STRIPE_CONNECT_COUNTRY_CODES as readonly string[]).includes(value)
  );
}

interface CreatorOverviewFormProps {
  organizationId: string;
  creatorId: string;
  name: string;
  internalNotes: string | null;
  owner: { name: string } | null;
  taxCountry: string | null;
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
  creatorId,
  name,
  internalNotes,
  owner,
  taxCountry,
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
    ownerName: owner?.name ?? "",
    taxCountry: isSupportedCountry(taxCountry) ? taxCountry : "",
    internalNotes: internalNotes ?? "",
    payoutMode: payoutMode === "auto" ? "auto" : "manual",
    channels: channels.map((c) => ({
      id: c.id,
      platform: c.platform,
      handle: c.handle,
      url: c.url ?? undefined,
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
      if (dirty.payoutMode || dirty.taxCountry || dirty.ownerName) {
        await updateSettings({
          organizationId: values.id,
          ...(dirty.payoutMode ? { payoutMode: values.payoutMode } : {}),
          ...(dirty.taxCountry
            ? { taxCountry: values.taxCountry || null }
            : {}),
          ...(dirty.ownerName ? { ownerName: values.ownerName } : {}),
        });
      }
    },
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <SectionShell
        title="Details"
        description="Anything you fill in here is prefilled for the creator. They can change it during onboarding. Notes stay internal."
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
                  <Input
                    {...field}
                    id="creator-name"
                    placeholder="Creator name"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            {owner ? (
              <Controller
                control={form.control}
                name="ownerName"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="owner-name">Their name</FieldLabel>
                    <Input {...field} id="owner-name" placeholder="Full name" />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            ) : null}
            <Controller
              control={form.control}
              name="taxCountry"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Country</FieldLabel>
                  <CountryCombobox
                    value={field.value}
                    onChange={field.onChange}
                    disabled={!!stripeAccountId}
                    invalid={fieldState.invalid}
                    items={STRIPE_CONNECT_COUNTRY_OPTIONS}
                    className="max-w-sm"
                  />
                  {stripeAccountId ? (
                    <p className="text-xs text-muted-foreground">
                      Stripe owns the country once an account exists.
                    </p>
                  ) : null}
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

      <Separator />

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

      <Separator />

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

      <Separator />

      <StripeConnectSection
        creatorId={creatorId}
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
