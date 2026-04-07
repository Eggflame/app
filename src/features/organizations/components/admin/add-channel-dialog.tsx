"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
import { adminCreateChannelAction } from "@/features/channels/actions";
import { createChannelSchema } from "@/features/channels/schemas";

const platforms = [
  { key: "youtube", label: "YouTube" },
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
  { key: "twitter", label: "Twitter / X" },
  { key: "substack", label: "Substack" },
  { key: "facebook", label: "Facebook" },
];

type FormValues = z.infer<typeof createChannelSchema>;

interface AddChannelDialogProps {
  organizationId: string;
  existingPlatforms: string[];
  children: React.ReactNode;
}

export function AddChannelDialog({
  organizationId,
  existingPlatforms,
  children,
}: AddChannelDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const availablePlatforms = platforms.filter(
    (p) => !existingPlatforms.includes(p.key),
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(createChannelSchema),
    defaultValues: {
      platform: "",
      handle: "",
      url: undefined,
    },
  });

  const { executeAsync, isPending } = useAction(adminCreateChannelAction, {
    onSuccess: () => {
      toast.success("Channel added");
      form.reset();
      setOpen(false);
      router.refresh();
    },
    onError: () => {
      toast.error("Failed to add channel");
    },
  });

  async function onSubmit(values: FormValues) {
    const url = values.url?.trim()
      ? values.url.startsWith("http")
        ? values.url
        : `https://${values.url}`
      : undefined;

    await executeAsync({
      organizationId,
      platform: values.platform,
      handle: values.handle,
      url,
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Channel</DialogTitle>
          <DialogDescription>
            Add a social media or content channel.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="platform"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Platform</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select platform" />
                    </SelectTrigger>
                    <SelectContent>
                      {availablePlatforms.map((p) => (
                        <SelectItem key={p.key} value={p.key}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="handle"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Handle</FieldLabel>
                  <Input placeholder="@username or handle" {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="url"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>URL (optional)</FieldLabel>
                  <Input
                    placeholder="https://..."
                    {...field}
                    value={field.value ?? ""}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button onClick={form.handleSubmit(onSubmit)} disabled={isPending}>
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Add Channel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
