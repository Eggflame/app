"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { FieldError } from "@/components/ui/field";
import { updateChannelsAction } from "@/features/creator-app/actions/update-channels";
import {
  type ChannelsInput,
  channelsSchema,
} from "@/features/creator-app/schema";
import { ChannelRowsEditor } from "@/features/creators/components/admin/channel-rows-editor";

function isInsidePopup(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest("[role='listbox'], [role='tooltip']"))
  );
}

export function ChannelsForm({
  channels,
}: {
  channels: ChannelsInput["channels"];
}) {
  const form = useForm<ChannelsInput>({
    resolver: zodResolver(channelsSchema),
    defaultValues: { channels },
  });
  const { executeAsync } = useAction(updateChannelsAction);
  const { isDirty, errors } = form.formState;
  const listError = errors.channels?.root?.message ?? errors.channels?.message;

  const save = form.handleSubmit(async (values) => {
    if (!form.formState.isDirty) return;
    const result = await executeAsync(values);
    if (result?.data) {
      form.reset({ channels: result.data.channels });
      toast.success("Channels saved");
      return;
    }
    form.setError("channels", {
      message: result?.serverError ?? "Could not save. Try again.",
    });
  });

  const rows = useWatch({ control: form.control, name: "channels" });
  const previousCount = useRef(rows.length);
  useEffect(() => {
    const removed = rows.length < previousCount.current;
    previousCount.current = rows.length;
    if (removed) void save();
  }, [rows.length, save]);

  return (
    <form
      className="flex flex-col gap-2"
      data-dirty={isDirty || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        if (isInsidePopup(next)) return;
        void save();
      }}
    >
      <ChannelRowsEditor control={form.control} name="channels" />
      {listError && <FieldError>{listError}</FieldError>}
    </form>
  );
}
