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
import { adminUpdateCreatorSettingsAction } from "@/features/creators/actions";
import { platformEntrySchema } from "@/features/creators/schema";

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
  platformMetadata: z.array(platformEntrySchema),
});

type FormValues = z.infer<typeof schema>;

interface CreatorSettingsSectionProps {
  organizationId: string;
  platformMetadata: Array<{ platform: string; followerCount: number }> | null;
  payoutMode: string;
}

export function CreatorSettingsSection({
  organizationId,
  platformMetadata,
  payoutMode,
}: CreatorSettingsSectionProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      platformMetadata:
        (platformMetadata as FormValues["platformMetadata"]) ?? [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "platformMetadata",
  });

  const { executeAsync, status } = useAction(adminUpdateCreatorSettingsAction, {
    onSuccess: () => {
      form.reset(form.getValues());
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
      payoutMode: (payoutMode as "auto" | "manual") ?? "manual",
      platformMetadata: values.platformMetadata,
    });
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
                  <div key={field.id} className="flex gap-2 items-start">
                    <Controller
                      name={`platformMetadata.${index}.platform`}
                      control={form.control}
                      render={({ field: selectField }) => (
                        <Field className="flex-1">
                          <Select
                            value={selectField.value}
                            onValueChange={selectField.onChange}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select..." />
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
                      name={`platformMetadata.${index}.followerCount`}
                      control={form.control}
                      render={({ field: numField, fieldState }) => (
                        <Field
                          data-invalid={fieldState.invalid}
                          className="flex-1"
                        >
                          <Input
                            type="number"
                            value={numField.value}
                            onChange={(e) =>
                              numField.onChange(
                                e.target.value ? Number(e.target.value) : 0,
                              )
                            }
                            placeholder="Followers"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => remove(index)}
                      className="mt-0.5 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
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
                    append({ platform: "youtube", followerCount: 0 })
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
