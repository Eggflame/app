"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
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
import { StepperBack, useStepper } from "@/components/ui/stepper";
import { Textarea } from "@/components/ui/textarea";
import { updateCreatorIdentityAction } from "@/features/creators/actions/onboarding";
import {
  CREATIVE_NICHES,
  type CreatorIdentityData,
  creatorIdentitySchema,
} from "@/features/creators/schemas/onboarding";

const NICHE_LABELS: Record<string, string> = {
  "artificial-intelligence": "Artificial Intelligence",
  "machine-learning": "Machine Learning",
  "data-science": "Data Science",
  "data-engineering": "Data Engineering",
  "software-engineering": "Software Engineering",
  "web-development": "Web Development",
  "mobile-development": "Mobile Development",
  "cloud-computing": "Cloud Computing",
  cybersecurity: "Cybersecurity",
  devops: "DevOps",
  blockchain: "Blockchain",
  robotics: "Robotics",
  "product-management": "Product Management",
  other: "Other",
};

export function CreatorIdentityStep({
  defaultValues,
}: {
  defaultValues?: CreatorIdentityData;
}) {
  const { next } = useStepper();

  const { executeAsync, isPending } = useAction(updateCreatorIdentityAction, {
    onSuccess: () => {
      next();
    },
    onError: () => {
      toast.error("Failed to update your identity.");
    },
  });
  const form = useForm<CreatorIdentityData>({
    resolver: zodResolver(creatorIdentitySchema),
    mode: "onSubmit",
    defaultValues,
  });

  const bioValue = form.watch("bio") ?? "";

  const onSubmit = async (data: CreatorIdentityData) => {
    // If nothing is updated, just skip to the next step
    if (!form.formState.isDirty) {
      next();
      return;
    }
    await executeAsync(data);
  };

  return (
    <form
      id="creator-identity-step"
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      <Card className="p-6">
        <FieldGroup>
          <div className="flex items-center gap-4">
            <div className="border-muted-foreground/30 flex size-20 shrink-0 flex-col items-center justify-center rounded-full border-2 border-dashed">
              <Camera className="text-muted-foreground size-6" />
              <span className="text-muted-foreground mt-1 text-[10px] font-medium uppercase">
                Upload
              </span>
            </div>
            <div>
              <h3 className="font-semibold">Profile Portrait</h3>
              <FieldDescription>
                Upload the logo of your organization/brand.
              </FieldDescription>
              <div className="mt-1 flex gap-2">
                <span className="bg-muted rounded px-2 py-0.5 text-xs font-medium">
                  JPG, PNG
                </span>
                <span className="bg-muted rounded px-2 py-0.5 text-xs font-medium">
                  MAX 5MB
                </span>
              </div>
            </div>
          </div>

          <Controller
            name="niche"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="niche">Creative Niche</FieldLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="niche" className="w-full">
                    <SelectValue placeholder="Select your area of expertise" />
                  </SelectTrigger>
                  <SelectContent>
                    {CREATIVE_NICHES.map((niche) => (
                      <SelectItem key={niche} value={niche}>
                        {NICHE_LABELS[niche] ?? niche}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Controller
            name="bio"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor="bio">Bio</FieldLabel>
                  <span className="text-muted-foreground text-sm">
                    {bioValue.length} / 300 characters
                  </span>
                </div>
                <Textarea
                  {...field}
                  id="bio"
                  placeholder="Briefly describe who you are as an organization/brand..."
                  maxLength={300}
                  rows={4}
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Controller
            name="websiteUrl"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="websiteUrl">Website</FieldLabel>
                <Input
                  {...field}
                  id="websiteUrl"
                  type="url"
                  placeholder="https://yourportfolio.com"
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        </FieldGroup>
      </Card>

      <div className="flex justify-between">
        <StepperBack />
        <Button type="submit" disabled={isPending} form="creator-identity-step">
          {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Continue
        </Button>
      </div>
    </form>
  );
}
