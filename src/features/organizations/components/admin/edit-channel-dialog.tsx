"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { adminUpdateChannelAction } from "@/features/channels/actions";

const schema = z.object({
  handle: z.string().min(1, "Handle is required"),
  url: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

interface EditChannelDialogProps {
  channelId: string;
  organizationId: string;
  platform: string;
  handle: string | null;
  url: string | null;
  children: React.ReactNode;
}

export function EditChannelDialog({
  channelId,
  organizationId,
  platform,
  handle,
  url,
  children,
}: EditChannelDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      handle: handle ?? "",
      url: url ?? "",
    },
  });

  const { executeAsync, isPending } = useAction(adminUpdateChannelAction, {
    onSuccess: () => {
      toast.success("Channel updated");
      setOpen(false);
      router.refresh();
    },
    onError: () => {
      toast.error("Failed to update channel");
    },
  });

  async function onSubmit(values: FormValues) {
    const normalizedUrl = values.url?.trim()
      ? values.url.startsWith("http")
        ? values.url
        : `https://${values.url}`
      : null;

    await executeAsync({
      id: channelId,
      organizationId,
      data: {
        handle: values.handle,
        url: normalizedUrl,
      },
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Channel</DialogTitle>
          <DialogDescription>
            Update the {platform} channel details.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <FieldGroup>
            <Field>
              <FieldLabel>Platform</FieldLabel>
              <Input value={platform} disabled />
            </Field>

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
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
