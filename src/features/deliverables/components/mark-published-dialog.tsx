"use client";

import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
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
  const [url, setUrl] = useState(currentUrl ?? "");
  const [channelId, setChannelId] = useState(currentChannelId ?? "");

  const { execute, isPending } = useAction(
    adminMarkDeliverablePublishedAction,
    {
      onSuccess: () => {
        toast.success("Deliverable marked as published");
        setOpen(false);
      },
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to mark as published"),
    },
  );

  const needsChannel = currentChannelId === null;
  const canSubmit =
    url.trim() !== "" && (!needsChannel || channelId !== "") && !isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setUrl(currentUrl ?? "");
          setChannelId(currentChannelId ?? "");
        }
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark deliverable published</DialogTitle>
          <DialogDescription>
            Record where {creatorName} published this deliverable. Publication
            is tracked separately from sign-off.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;
            execute({
              deliverableId,
              publishedUrl: url.trim(),
              ...(needsChannel ? { channelId } : {}),
            });
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="publishedUrl">Published URL</FieldLabel>
              <Input
                id="publishedUrl"
                type="url"
                placeholder="https://…"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </Field>

            {needsChannel && (
              <Field>
                <FieldLabel htmlFor="publicationChannel">Channel</FieldLabel>
                <Select value={channelId} onValueChange={setChannelId}>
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
                          <PlatformIcon platform={channel.platform} size={14} />
                          {channel.handle}
                          <span className="text-muted-foreground">
                            {PLATFORM_LABELS[channel.platform]}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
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
              Mark published
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
