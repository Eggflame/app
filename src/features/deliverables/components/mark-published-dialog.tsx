"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions";
import type { PublicationChannel } from "@/features/deliverables/publication";
import { markDeliverablePublishedSchema } from "@/features/deliverables/schema";

const formSchema = markDeliverablePublishedSchema.omit({
  deliverableId: true,
});

const formSchemaWithChannel = formSchema.extend({
  channelId: z.string().min(1, "Select a channel"),
});

type FormValues = z.infer<typeof formSchema>;

interface MarkPublishedDialogProps {
  deliverableId: string;
  creatorName: string;
  channels: PublicationChannel[];
  currentChannelId: string | null;
  currentUrl: string | null;
  children: React.ReactNode;
}

export function MarkPublishedDialog({
  deliverableId,
  creatorName,
  channels,
  currentChannelId,
  currentUrl,
  children,
}: MarkPublishedDialogProps) {
  const [open, setOpen] = useState(false);

  const needsChannel = currentChannelId === null;
  const isEdit = currentUrl !== null;
  const defaultValues: FormValues = {
    publishedUrl: currentUrl ?? "",
    channelId: currentChannelId ?? "",
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(needsChannel ? formSchemaWithChannel : formSchema),
    defaultValues,
  });

  const { executeAsync, isPending } = useAction(
    adminMarkDeliverablePublishedAction,
    {
      onSuccess: () => {
        toast.success(
          isEdit ? "Publication updated" : "Deliverable marked as published",
        );
        setOpen(false);
      },
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to mark as published"),
    },
  );

  async function onSubmit(values: FormValues) {
    await executeAsync({
      deliverableId,
      publishedUrl: values.publishedUrl,
      ...(needsChannel ? { channelId: values.channelId } : {}),
    });
  }

  const values = form.watch();
  const canSubmit =
    values.publishedUrl.trim() !== "" &&
    (!needsChannel || (values.channelId ?? "") !== "") &&
    !isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) form.reset(defaultValues);
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Edit publication" : "Mark deliverable published"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? `Correct where ${creatorName} published this deliverable. The original publication date is kept.`
              : `Record where ${creatorName} published this deliverable. Publication is tracked separately from sign-off.`}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="publishedUrl"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="publishedUrl">Published URL</FieldLabel>
                  <Input
                    id="publishedUrl"
                    type="url"
                    placeholder="https://…"
                    {...field}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            {needsChannel && (
              <Controller
                control={form.control}
                name="channelId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="publicationChannel">
                      Channel
                    </FieldLabel>
                    <Select
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger
                        id="publicationChannel"
                        aria-label="Channel"
                        className="w-full"
                      >
                        <SelectValue placeholder="Select a channel" />
                      </SelectTrigger>
                      <SelectContent>
                        {channels.map((channel) => (
                          <SelectItem key={channel.id} value={channel.id}>
                            <span className="inline-flex items-center gap-2">
                              <PlatformIcon
                                platform={channel.platform}
                                size={14}
                              />
                              {channel.handle}
                              <span className="text-muted-foreground">
                                {PLATFORM_LABELS[channel.platform]}
                              </span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            )}
          </FieldGroup>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit} className="px-4">
              {isPending && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? "Save publication" : "Mark published"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
