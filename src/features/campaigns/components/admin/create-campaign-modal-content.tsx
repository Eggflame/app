"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerInput } from "@/components/ui/date-picker";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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
import { createCampaignSchema } from "@/features/campaigns/schema";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useRouter } from "next/navigation";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

// Admin action extends the base schema with brandId and autoFinalize
const adminCreateCampaignSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
  autoFinalize: z.boolean().optional(),
});

type AdminCreateCampaignInput = z.infer<typeof adminCreateCampaignSchema>;

interface CreateCampaignModalContentProps {
  onSuccess?: () => void;
  createMore?: boolean;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
  };
}

export const CreateCampaignModalContent = forwardRef(
  (
    { onSuccess, createMore, entityOptions }: CreateCampaignModalContentProps,
    ref,
  ) => {
    const router = useRouter();
    const nameInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<AdminCreateCampaignInput>({
      resolver: zodResolver(adminCreateCampaignSchema) as Resolver<AdminCreateCampaignInput>,
      defaultValues: {
        name: "",
        brief: "",
        brandId: "",
        creatorId: "",
        budget: 0,
        autoFinalize: false,
      },
    });

    const watchBrandId = form.watch("brandId");
    const watchCreatorId = form.watch("creatorId");
    const watchBudget = form.watch("budget");
    const showAutoFinalize =
      !!watchBrandId &&
      !!watchCreatorId &&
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
        if (createMore) {
          form.reset();
          nameInputRef.current?.focus();
        } else {
          onSuccess?.();
          router.refresh();
        }
      },
      onError: () => {
        toast.error("Failed to create campaign");
      },
    });

    useEffect(() => {
      nameInputRef.current?.focus();
    }, []);

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit((values) => execute(values as any))(),
      isPending: status === "executing",
    }));

    return (
      <div className="space-y-6">
        {/* Name Input */}
        <div className="space-y-1">
          <input
            {...form.register("name")}
            placeholder="Campaign name"
            ref={(e) => {
              form.register("name").ref(e);
              nameInputRef.current = e;
            }}
            className="w-full bg-transparent text-2xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/50 outline-none"
          />
          <FieldError errors={[form.formState.errors.name]} />
        </div>

        {/* Brief / Description */}
        <div className="space-y-1">
          <Textarea
            {...form.register("brief")}
            placeholder="Campaign brief or description..."
            className="min-h-25 border-none shadow-none focus-visible:ring-0 resize-none text-sm"
          />
          <FieldError errors={[form.formState.errors.brief]} />
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 pt-4 border-t">
          <Field>
            <FieldLabel>Brand</FieldLabel>
            <Controller
              control={form.control}
              name="brandId"
              render={({ field }) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger className="h-8 w-full transition-none">
                    <SelectValue placeholder="Select brand" />
                  </SelectTrigger>
                  <SelectContent>
                    {entityOptions.brands.map((brand) => (
                      <SelectItem key={brand.id} value={brand.id}>
                        {brand.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[form.formState.errors.brandId]} />
          </Field>
          <Field>
            <FieldLabel>Creator</FieldLabel>
            <Controller
              control={form.control}
              name="creatorId"
              render={({ field }) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger className="h-8 w-full transition-none">
                    <SelectValue placeholder="Select creator" />
                  </SelectTrigger>
                  <SelectContent>
                    {entityOptions.creators.map((creator) => (
                      <SelectItem key={creator.id} value={creator.id}>
                        {creator.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[form.formState.errors.creatorId]} />
          </Field>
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
          <Field>
            <FieldLabel>Budget</FieldLabel>
            <Input
              type="number"
              {...form.register("budget", { valueAsNumber: true })}
              placeholder="0.00"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.budget]} />
          </Field>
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
                  When unchecked, invoice is created as a draft for your review
                </p>
              </Field>
            )}
          />
        )}
      </div>
    );
  },
);

CreateCampaignModalContent.displayName = "CreateCampaignModalContent";
