"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  PLATFORM_LABELS,
  PLATFORM_OPTIONS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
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
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { adminUpdateCreatorChannelsAction } from "@/features/creators/actions";
import { canDeleteChannel } from "@/features/creators/channel-rules";
import { channelEntrySchema } from "@/features/creators/schema";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

const schema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  channels: z.array(channelEntrySchema),
});

type FormValues = z.infer<typeof schema>;

interface CreatorOverviewFormProps {
  organizationId: string;
  name: string;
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
  channels,
}: CreatorOverviewFormProps) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const defaultValues: FormValues = {
    id: organizationId,
    name,
    channels: channels.map((c) => ({
      id: c.id,
      platform: c.platform,
      handle: c.handle,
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

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;
  const dirtyFields = form.formState.dirtyFields;

  useDirtyGuard(isDirty);

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    setIsSubmitting(true);
    try {
      const detailsDirty = Boolean(dirtyFields.name);
      const channelsDirty = Boolean(dirtyFields.channels);

      if (detailsDirty) {
        await updateOrg({
          id: values.id,
          name: values.name,
        });
      }
      if (channelsDirty) {
        await updateChannels({
          organizationId: values.id,
          channels: values.channels,
        });
      }
      form.reset(values);
      toast.success("Changes saved");
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDiscard() {
    form.reset(defaultValues);
    setDiscardOpen(false);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8 pb-32">
      <SectionShell title="Details" description="Update creator name.">
        <FieldSet>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input {...field} placeholder="Creator name" />
                  <FieldDescription>
                    Visible to members and on shared documents.
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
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
        <div className="rounded-md border">
          <div className="grid grid-cols-[200px_1fr_140px_40px] gap-3 border-b px-3 py-2 font-[family-name:var(--font-sans)] text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
            <span>PLATFORM</span>
            <span>HANDLE</span>
            <span className="text-right">FOLLOWERS</span>
            <span />
          </div>

          {fields.map((field, index) => {
            const gate = canDeleteChannel(fields.length);
            const platformValue = form.watch(`channels.${index}.platform`);
            const platformLabel = PLATFORM_LABELS[platformValue] ?? "channel";
            const trashButton = (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => remove(index)}
                disabled={!gate.allowed}
                aria-label={`Remove ${platformLabel} channel`}
              >
                <Trash2 className="size-3.5" />
              </Button>
            );
            return (
              <div
                key={field.id}
                className="grid grid-cols-[200px_1fr_140px_40px] items-center gap-3 border-b px-3 py-2 last:border-b-0"
              >
                <Controller
                  name={`channels.${index}.platform`}
                  control={form.control}
                  render={({ field: selectField }) => (
                    <Select
                      value={selectField.value}
                      onValueChange={selectField.onChange}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLATFORM_OPTIONS.map((p) => (
                          <SelectItem key={p} value={p}>
                            <span className="inline-flex items-center gap-2">
                              <PlatformIcon platform={p} size={14} />
                              {PLATFORM_LABELS[p]}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <Controller
                  name={`channels.${index}.handle`}
                  control={form.control}
                  render={({ field: handleField, fieldState }) => (
                    <Input
                      {...handleField}
                      placeholder="@handle"
                      aria-invalid={fieldState.invalid || undefined}
                      className="h-9 text-sm"
                    />
                  )}
                />
                <Controller
                  name={`channels.${index}.followerCount`}
                  control={form.control}
                  render={({ field: numField }) => (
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
                      onBlur={numField.onBlur}
                      name={numField.name}
                      ref={numField.ref}
                      placeholder="0"
                      className="h-9 text-right text-sm"
                    />
                  )}
                />
                {gate.allowed ? (
                  trashButton
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>{trashButton}</span>
                    </TooltipTrigger>
                    <TooltipContent>{gate.reason}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            );
          })}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-center rounded-none rounded-b-md text-xs text-muted-foreground hover:bg-muted/50"
            onClick={() =>
              append({
                platform: "youtube",
                handle: "",
                followerCount: undefined,
              })
            }
          >
            <Plus className="size-3.5" />
            Add channel
          </Button>
        </div>
      </SectionShell>

      <StickyFooter>
        <StickyFooterStatus
          message={isDirty ? "You have unsaved changes" : "No unsaved changes"}
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDiscardOpen(true)}
            disabled={!isDirty || isSubmitting}
          >
            Discard
          </Button>
          <Button type="submit" disabled={!isDirty || !isValid || isSubmitting}>
            {isSubmitting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </StickyFooter>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This will revert the form to
              the last saved state.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
