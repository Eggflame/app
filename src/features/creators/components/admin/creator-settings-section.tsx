"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminUpdateCreatorChannelsAction } from "@/features/creators/actions";
import { channelEntrySchema } from "@/features/creators/schema";
import { canDeleteChannel } from "@/features/eligibility/eligibility";
import type { ChannelPlatform } from "@/generated/prisma/enums";

const PLATFORMS = [
  { value: "youtube", label: "YouTube" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "twitter", label: "Twitter/X" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "substack", label: "Substack" },
  { value: "other", label: "Other" },
] as const;

const schema = z.object({
  channels: z.array(channelEntrySchema),
});

type FormValues = z.infer<typeof schema>;

interface CreatorSettingsSectionProps {
  organizationId: string;
  channels: Array<{
    id: string;
    platform: ChannelPlatform;
    handle: string;
    url: string | null;
    followerCount: number | null;
  }>;
}

export function CreatorSettingsSection({
  organizationId,
  channels,
}: CreatorSettingsSectionProps) {
  const router = useRouter();

  const defaultValues: FormValues = {
    channels: channels.map((c) => ({
      id: c.id,
      platform: c.platform,
      handle: c.handle,
      url: c.url ?? "",
      followerCount: c.followerCount ?? undefined,
    })),
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "channels",
  });

  const { executeAsync, status } = useAction(adminUpdateCreatorChannelsAction, {
    onSuccess: () => {
      toast.success("Channels saved");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save channels");
    },
  });

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    await executeAsync({
      organizationId,
      channels: values.channels,
    });
    form.reset(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <SectionShell
        title="Platforms and channels"
        description="Where this creator publishes content and audience size."
        action={
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || !isDirty}
            className="px-4"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Save channels
          </Button>
        }
      >
        <FieldSet>
          <FieldGroup>
            <div>
              <FieldLabel className="mb-2">Channels</FieldLabel>
              <div className="space-y-2">
                {fields.map((field, index) => (
                  <div
                    key={field.id}
                    className="grid gap-2 items-start"
                    style={{
                      gridTemplateColumns: "140px 1fr 1fr 120px 32px",
                    }}
                  >
                    <Controller
                      name={`channels.${index}.platform`}
                      control={form.control}
                      render={({ field: selectField }) => (
                        <Field>
                          <Select
                            value={selectField.value}
                            onValueChange={selectField.onChange}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Platform" />
                            </SelectTrigger>
                            <SelectContent>
                              {PLATFORMS.map((p) => (
                                <SelectItem key={p.value} value={p.value}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      )}
                    />
                    <Controller
                      name={`channels.${index}.handle`}
                      control={form.control}
                      render={({ field: handleField, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <Input
                            {...handleField}
                            placeholder="Handle (e.g. @arjancodes)"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <Controller
                      name={`channels.${index}.url`}
                      control={form.control}
                      render={({ field: urlField, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <Input
                            {...urlField}
                            value={urlField.value ?? ""}
                            placeholder="https://… (optional)"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <Controller
                      name={`channels.${index}.followerCount`}
                      control={form.control}
                      render={({ field: numField, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <Input
                            type="number"
                            value={numField.value ?? ""}
                            onChange={(e) =>
                              numField.onChange(
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                              )
                            }
                            placeholder="Followers"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    {(() => {
                      const gate = canDeleteChannel(fields.length);
                      const platformValue = form.watch(
                        `channels.${index}.platform`,
                      );
                      const platformLabel =
                        PLATFORMS.find((p) => p.value === platformValue)
                          ?.label ?? "channel";
                      const trashButton = (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => remove(index)}
                          disabled={!gate.allowed}
                          className="mt-0.5 text-muted-foreground hover:text-destructive"
                          aria-label={`Remove ${platformLabel} channel`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      );
                      if (gate.allowed) return trashButton;
                      return (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span>{trashButton}</span>
                          </TooltipTrigger>
                          <TooltipContent>{gate.reason}</TooltipContent>
                        </Tooltip>
                      );
                    })()}
                  </div>
                ))}
                {fields.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No channels yet.
                  </p>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground -ml-2"
                  onClick={() =>
                    append({
                      platform: "youtube",
                      handle: "",
                      url: "",
                      followerCount: undefined,
                    })
                  }
                >
                  <Plus className="size-3.5" />
                  Add channel
                </Button>
              </div>
            </div>
          </FieldGroup>
        </FieldSet>
      </SectionShell>
    </form>
  );
}
