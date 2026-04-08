"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerInput } from "@/components/ui/date-picker";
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
import { Textarea } from "@/components/ui/textarea";
import { adminCreateCampaignAction } from "@/features/campaigns/actions";
import { createCampaignSchema } from "@/features/campaigns/schemas";

// Extend the schema to include brandId selection and autoFinalize
const schema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
  autoFinalize: z.boolean().optional(),
});

type FormValues = z.infer<typeof schema>;

interface CreateCampaignFormProps {
  brands: { id: string; name: string }[];
  creators: { id: string; name: string }[];
}

export function CreateCampaignForm({
  brands,
  creators,
}: CreateCampaignFormProps) {
  const router = useRouter();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      name: "",
      brief: "",
      status: "draft",
      brandId: "",
      creatorId: "",
      platformFeeRate: 15,
      autoFinalize: false,
    },
  });

  const watchBrandId = form.watch("brandId");
  const watchCreatorId = form.watch("creatorId");
  const watchBudget = form.watch("budget");
  const showAutoFinalize =
    !!watchBrandId &&
    !!watchCreatorId &&
    watchCreatorId !== "none" &&
    !!watchBudget &&
    watchBudget > 0;

  const { execute, status } = useAction(adminCreateCampaignAction, {
    onSuccess: ({ data }) => {
      if (data?.invoice && data?.campaign) {
        const amount = (data.campaign.budget ?? 0).toFixed(2);
        if (data.campaign.budget && form.getValues("autoFinalize")) {
          toast.success(
            `Campaign created. Invoice for \u20AC${amount} generated.`,
          );
        } else {
          toast.success("Campaign created. Draft invoice ready for review.");
        }
      } else if (data?.invoiceReason) {
        toast.success(
          `Campaign created. No invoice generated: ${data.invoiceReason}`,
        );
      } else {
        toast.success("Campaign created successfully");
      }
      router.push("/admin/campaigns");
    },
    onError: () => {
      toast.error("Failed to create campaign");
    },
  });

  function onSubmit(values: FormValues) {
    execute(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <FieldSet>
        <FieldGroup>
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="brandId"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Brand</FieldLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select brand" />
                    </SelectTrigger>
                    <SelectContent>
                      {brands.map((brand) => (
                        <SelectItem key={brand.id} value={brand.id}>
                          {brand.name}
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
              name="creatorId"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Creator (Optional)</FieldLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select creator" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {creators.map((creator) => (
                        <SelectItem key={creator.id} value={creator.id}>
                          {creator.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Campaign Name</FieldLabel>
                <Input {...field} placeholder="Summer Campaign 2024" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            control={form.control}
            name="brief"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Brief</FieldLabel>
                <Textarea
                  {...field}
                  placeholder="Describe the campaign objectives..."
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="budget"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Budget</FieldLabel>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="5000"
                    value={field.value || ""}
                    onChange={(e) => field.onChange(e.target.valueAsNumber)}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="platformFeeRate"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Platform Fee (%)</FieldLabel>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    placeholder="15"
                    value={field.value ?? 15}
                    onChange={(e) => field.onChange(e.target.valueAsNumber)}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="status"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Status</FieldLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="startDate"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Start Date</FieldLabel>
                  <DatePickerInput
                    value={
                      field.value instanceof Date
                        ? field.value.toISOString().split("T")[0]
                        : field.value || ""
                    }
                    onChange={field.onChange}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="endDate"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>End Date</FieldLabel>
                  <DatePickerInput
                    value={
                      field.value instanceof Date
                        ? field.value.toISOString().split("T")[0]
                        : field.value || ""
                    }
                    onChange={field.onChange}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          {showAutoFinalize && (
            <Controller
              control={form.control}
              name="autoFinalize"
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                    <FieldLabel className="mb-0">
                      Auto-send invoice to brand
                    </FieldLabel>
                  </div>
                  <p className="text-muted-foreground text-sm mt-1">
                    When unchecked, invoice is created as a draft for your
                    review
                  </p>
                </Field>
              )}
            />
          )}

          <Button
            type="submit"
            disabled={status === "executing"}
            className="w-fit"
            size="lg"
          >
            {status === "executing" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Create Campaign
          </Button>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
