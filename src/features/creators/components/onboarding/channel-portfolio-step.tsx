"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info, Loader2, Plus } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveChannelPortfolioAction } from "@/features/creators/actions/onboarding";
import {
  type ChannelPortfolioData,
  channelPortfolioSchema,
} from "@/features/creators/schemas/onboarding";

const DEFAULT_PLATFORMS = [
  { platform: "Instagram", username: "", profileUrl: "" },
  { platform: "YouTube", username: "", profileUrl: "" },
  { platform: "TikTok", username: "", profileUrl: "" },
];

const PLATFORM_LABELS: Record<
  string,
  { username: string; urlPlaceholder: string }
> = {
  Instagram: {
    username: "@Username",
    urlPlaceholder: "https://instagram.com/...",
  },
  YouTube: {
    username: "Channel Name",
    urlPlaceholder: "https://youtube.com/c/...",
  },
  TikTok: { username: "@Username", urlPlaceholder: "https://tiktok.com/@..." },
};

export function ChannelPortfolioStep({
  defaultValues,
  onNext,
  onBack,
}: {
  defaultValues?: ChannelPortfolioData;
  onNext: (data: ChannelPortfolioData) => void;
  onBack: () => void;
}) {
  const form = useForm<ChannelPortfolioData>({
    resolver: zodResolver(channelPortfolioSchema),
    mode: "onSubmit",
    defaultValues: defaultValues ?? { accounts: DEFAULT_PLATFORMS },
  });

  const { fields, append } = useFieldArray({
    control: form.control,
    name: "accounts",
  });

  const { executeAsync, isPending } = useAction(saveChannelPortfolioAction, {
    onSuccess: () => {
      onNext(form.getValues());
    },
    onError: () => {
      toast.error("Failed to save your portfolio.");
    },
  });

  const onSubmit = async (data: ChannelPortfolioData) => {
    if (!form.formState.isDirty) {
      onNext(data);
      return;
    }
    await executeAsync(data);
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      <Card className="p-6">
        <FieldGroup>
          <div>
            <h2 className="text-xl font-bold">Channels</h2>
            <FieldDescription>
              Add the platforms where you are most active and influential.
            </FieldDescription>
          </div>

          {fields.map((item, index) => {
            const labels = PLATFORM_LABELS[item.platform] ?? {
              username: "Username",
              urlPlaceholder: "https://...",
            };

            return (
              <div key={item.id} className="flex flex-col gap-3">
                <h3 className="font-semibold">{item.platform}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Controller
                    name={`accounts.${index}.username`}
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <span className="text-sm font-medium">
                          {labels.username}
                        </span>
                        <Input {...field} placeholder="Enter handle" />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name={`accounts.${index}.profileUrl`}
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <span className="text-sm font-medium">
                          Link to Profile
                        </span>
                        <Input {...field} placeholder={labels.urlPlaceholder} />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() =>
              append({ platform: "", username: "", profileUrl: "" })
            }
            className="text-primary flex items-center gap-1.5 text-sm font-medium"
          >
            <Plus className="size-4" />
            Add another platform
          </button>

          <div className="bg-muted/50 flex items-start gap-3 rounded-md p-4">
            <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <p className="text-muted-foreground text-sm">
              <strong className="text-foreground">Note:</strong> Our team will
              manually verify these stats before campaign approval. Ensuring
              profile links are correct speeds up the process.
            </p>
          </div>
        </FieldGroup>
      </Card>

      <div className="flex gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={isPending}
        >
          Back
        </Button>
        <Button type="submit" className="flex-1" disabled={isPending}>
          {isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            "Continue"
          )}
        </Button>
      </div>
    </form>
  );
}
