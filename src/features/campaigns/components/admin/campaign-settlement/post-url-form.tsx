"use client";

import { useAction } from "next-safe-action/hooks";
import { type ChangeEvent, type ComponentProps, useState } from "react";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { channelDisplayHandle } from "@/features/creators/channel-url";
import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions";
import { resolveChannelForPostUrl } from "@/features/deliverables/post-url";
import type { PublicationChannel } from "@/features/deliverables/publication";
import { markDeliverablePublishedSchema } from "@/features/deliverables/schema";
import { cn } from "@/lib/utils";
import { whenSucceeded } from "@/lib/when-succeeded";
import { EDITOR_CONTAINER_CLASS } from "./campaign-editor";
import { SectionLabel } from "./section-label";
import { firstValidationMessage } from "./tracked-link";

export function validatePostUrl(value: string): string | null {
  const result =
    markDeliverablePublishedSchema.shape.publishedUrl.safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? null);
}

export type SavedPublication = {
  publishedUrl: string;
  publishedAt: Date;
  channelId: string;
};

export function PostUrlForm({
  mode,
  deliverableId,
  creatorName,
  channels,
  initialUrl = "",
  initialChannelId = null,
  onSaved,
  onCancel,
}: {
  mode: "publish" | "edit";
  deliverableId: string;
  creatorName: string;
  channels: PublicationChannel[];
  initialUrl?: string;
  initialChannelId?: string | null;
  onSaved: (saved: SavedPublication) => void;
  onCancel?: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [channelDraft, setChannelDraft] = useState("");

  const save = useAction(adminMarkDeliverablePublishedAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      setUrl("");
      setChannelDraft("");
      onSaved(data);
    },
    onError: ({ error }) => {
      const message = firstValidationMessage(error.validationErrors);
      if (message) {
        setUrlError(message);
        return;
      }
      toast.error(error.serverError ?? "Failed to save the post URL");
    },
  });

  const trimmed = url.trim();
  const isValid = trimmed !== "" && validatePostUrl(trimmed) === null;
  const resolved = resolveChannelForPostUrl(trimmed, channels);
  const savedChannel = channels.find(
    (channel) =>
      channel.id === initialChannelId && channel.platform === resolved.platform,
  );
  const pickedChannelId = channelDraft || savedChannel?.id || "";
  const needsChannel = isValid && resolved.channelId === null;
  const canSubmit =
    isValid && (!needsChannel || pickedChannelId !== "") && !save.isPending;
  const isEdit = mode === "edit";

  const urlInputProps = {
    type: "text",
    inputMode: "url",
    value: url,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setUrl(event.target.value);
      setUrlError(null);
    },
    onBlur: () => {
      if (trimmed !== "") setUrlError(validatePostUrl(trimmed));
    },
    placeholder: "Post URL",
    "aria-label": `Post URL for ${creatorName}`,
    "aria-invalid": urlError !== null,
  } satisfies ComponentProps<"input">;

  const platformIcon = (className: string) =>
    resolved.platform && (
      <span
        role="img"
        aria-label={PLATFORM_LABELS[resolved.platform]}
        className={cn("pointer-events-none flex", className)}
      >
        <PlatformIcon platform={resolved.platform} size={14} />
      </span>
    );

  const editField = (
    <div className="relative w-full">
      {platformIcon("absolute top-1/2 left-2.5 -translate-y-1/2")}
      <Input
        {...urlInputProps}
        autoFocus
        className={cn("h-9 text-sm", resolved.platform && "pl-8")}
      />
    </div>
  );

  const channelSelect = needsChannel && (
    <Select value={pickedChannelId} onValueChange={setChannelDraft}>
      <SelectTrigger aria-label="Channel" className="w-full text-xs">
        <SelectValue placeholder="Channel" />
      </SelectTrigger>
      <SelectContent>
        {channels.map((channel) => (
          <SelectItem key={channel.id} value={channel.id}>
            <span className="inline-flex items-center gap-2">
              <PlatformIcon platform={channel.platform} size={14} />
              {PLATFORM_LABELS[channel.platform]} ·{" "}
              {channelDisplayHandle(channel.platform, channel.handle)}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const saveButton = (
    <Button
      type="submit"
      variant={isEdit ? "default" : "ghost"}
      size="sm"
      className={cn("shrink-0", !isEdit && "mr-1.5 h-8")}
      disabled={!canSubmit}
    >
      {save.isPending && <SpinnerIcon className="size-3.5 animate-spin" />}
      Save
    </Button>
  );

  const message = urlError ? (
    <FieldError className="text-xs">{urlError}</FieldError>
  ) : (
    !isEdit && (
      <p className="text-xs text-muted-foreground">
        Saving publishes the deliverable.
      </p>
    )
  );

  return (
    <form
      className={cn("flex flex-col", isEdit ? "gap-3" : "gap-1.5")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) return;
        void whenSucceeded(
          save.executeAsync({
            deliverableId,
            publishedUrl: trimmed,
            ...(needsChannel ? { channelId: pickedChannelId } : {}),
          }),
          (data) => {
            if (data)
              toast.success(
                mode === "publish"
                  ? "Deliverable published"
                  : "Post URL updated",
              );
          },
        );
      }}
    >
      {isEdit ? (
        <>
          <SectionLabel>Edit post URL</SectionLabel>
          {editField}
          {channelSelect}
          {message}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            {saveButton}
          </div>
        </>
      ) : (
        <>
          <InputGroup className={cn("h-11 rounded-lg", EDITOR_CONTAINER_CLASS)}>
            {platformIcon("ml-3 shrink-0")}
            <InputGroupInput {...urlInputProps} className="h-full" />
            {saveButton}
          </InputGroup>
          {channelSelect}
          {message}
        </>
      )}
    </form>
  );
}
