"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { adminUpdateCreatorSettingsAction } from "@/features/organizations/actions";
import { platformEntrySchema } from "@/features/organizations/schemas";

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
  payoutMode: z.enum(["auto", "manual"]),
});

type FormValues = z.infer<typeof schema>;

interface CreatorSettingsCardProps {
  organizationId: string;
  platformMetadata: Array<{ platform: string; followerCount: number }> | null;
  payoutMode: string;
}

export function CreatorSettingsCard({
  organizationId,
  platformMetadata,
  payoutMode,
}: CreatorSettingsCardProps) {
  const router = useRouter();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      platformMetadata:
        (platformMetadata as FormValues["platformMetadata"]) ?? [],
      payoutMode: (payoutMode as "auto" | "manual") ?? "manual",
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "platformMetadata",
  });

  const { executeAsync, status } = useAction(adminUpdateCreatorSettingsAction, {
    onSuccess: () => {
      form.reset(form.getValues());
      toast.success("Creator settings saved");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to save creator settings");
    },
  });

  const isSubmitting = status === "executing";
  const isDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;

  async function onSubmit(values: FormValues) {
    if (!isDirty) return;
    await executeAsync({
      organizationId,
      ...values,
    });
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <Card>
        <CardHeader>
          <CardTitle>Creator Settings</CardTitle>
          <CardDescription>
            Platform metadata and payout configuration.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldSet>
            <FieldGroup>
              <Controller
                control={form.control}
                name="payoutMode"
                render={({ field }) => (
                  <Field>
                    <FieldLabel>Payout Mode</FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">Manual</SelectItem>
                        <SelectItem value="auto">Automatic</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              />

              <div>
                <FieldLabel className="mb-3">Platforms</FieldLabel>
                <div className="space-y-3">
                  {fields.map((field, index) => (
                    <div key={field.id} className="flex gap-3 items-end">
                      <Controller
                        name={`platformMetadata.${index}.platform`}
                        control={form.control}
                        render={({ field: selectField }) => (
                          <Field className="flex-1">
                            {index === 0 && (
                              <FieldLabel className="text-xs text-muted-foreground">
                                Platform
                              </FieldLabel>
                            )}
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
                            {index === 0 && (
                              <FieldLabel className="text-xs text-muted-foreground">
                                Followers
                              </FieldLabel>
                            )}
                            <Input
                              type="number"
                              value={numField.value}
                              onChange={(e) =>
                                numField.onChange(
                                  e.target.value ? Number(e.target.value) : 0,
                                )
                              }
                              placeholder="0"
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
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      append({ platform: "youtube", followerCount: 0 })
                    }
                  >
                    <Plus className="size-3.5 mr-1" />
                    Add Platform
                  </Button>
                </div>
              </div>
            </FieldGroup>
          </FieldSet>
        </CardContent>
        <CardFooter className="border-t px-6 py-4">
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || !isDirty}
            size="sm"
          >
            {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Changes
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
