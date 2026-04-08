"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePickerInput } from "@/components/ui/date-range-picker";
import {
  Field,
  FieldDescription,
  FieldError,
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
import { Textarea } from "@/components/ui/textarea";
import { adminCreateCampaignAction } from "@/features/campaigns/actions";
import { createCampaignSchema } from "@/features/campaigns/schemas";

const adminCreateCampaignSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
  autoFinalize: z.boolean().optional(),
});

type AdminCreateCampaignInput = z.infer<typeof adminCreateCampaignSchema>;

interface CreateCampaignModalContentProps {
  onSuccess?: () => void;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
  };
}

export const CreateCampaignModalContent = forwardRef(
  ({ onSuccess, entityOptions }: CreateCampaignModalContentProps, ref) => {
    const router = useRouter();
    const nameInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<AdminCreateCampaignInput>({
      resolver: zodResolver(
        adminCreateCampaignSchema,
      ) as Resolver<AdminCreateCampaignInput>,
      defaultValues: {
        name: "",
        brief: "",
        brandId: "",
        creatorId: "",
        budget: 0,
        platformFeeRate: 15,
        autoFinalize: false,
      },
    });

    const watchBrandId = form.watch("brandId");
    const watchCreatorId = form.watch("creatorId");
    const watchBudget = form.watch("budget");
    const showAutoFinalize =
      !!watchBrandId && !!watchCreatorId && !!watchBudget && watchBudget > 0;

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
        onSuccess?.();
        router.refresh();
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
      <div className="space-y-4">
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <div className="pb-3 border-b">
              <input
                {...field}
                ref={(e) => {
                  field.ref(e);
                  nameInputRef.current = e;
                }}
                placeholder="Campaign name"
                className="w-full bg-transparent text-xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/40 outline-none"
              />
              <FieldError errors={[fieldState.error]} />
            </div>
          )}
        />

        <Controller
          name="brief"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Brief
              </FieldLabel>
              <Textarea
                {...field}
                placeholder="Describe the campaign goals, deliverables, and creative direction..."
                className="min-h-20 text-sm resize-none"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <div className="grid grid-cols-2 gap-3 pt-3 border-t">
          <Controller
            name="brandId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Brand
                </FieldLabel>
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
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="creatorId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Creator
                </FieldLabel>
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
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Field className="gap-1.5 col-span-1">
            <FieldLabel className="text-xs text-muted-foreground">
              Schedule
            </FieldLabel>
            <DateRangePickerInput
              value={{
                from: form.watch("startDate")
                  ? new Date(form.watch("startDate") as string | Date)
                  : undefined,
                to: form.watch("endDate")
                  ? new Date(form.watch("endDate") as string | Date)
                  : undefined,
              }}
              onChange={(range) => {
                form.setValue(
                  "startDate",
                  range?.from
                    ? new Date(range.from.toISOString().split("T")[0])
                    : undefined,
                  { shouldValidate: true },
                );
                form.setValue(
                  "endDate",
                  range?.to
                    ? new Date(range.to.toISOString().split("T")[0])
                    : undefined,
                  { shouldValidate: true },
                );
              }}
            />
          </Field>

          <Controller
            name="budget"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Budget (EUR)
                </FieldLabel>
                <Input
                  type="number"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value === "" ? 0 : Number(e.target.value),
                    )
                  }
                  onBlur={field.onBlur}
                  ref={field.ref}
                  placeholder="0.00"
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="platformFeeRate"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5 col-span-2">
                <FieldLabel className="text-xs text-muted-foreground">
                  Platform Fee (%)
                </FieldLabel>
                <Input
                  type="number"
                  value={field.value ?? 15}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value === "" ? 15 : Number(e.target.value),
                    )
                  }
                  onBlur={field.onBlur}
                  ref={field.ref}
                  min={0}
                  max={100}
                  step={0.5}
                  placeholder="15"
                  className="h-8 text-sm"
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
              <Field orientation="horizontal" className="gap-2 pt-2">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
                <div>
                  <FieldLabel className="text-sm">
                    Auto-send invoice to brand
                  </FieldLabel>
                  <FieldDescription>
                    When unchecked, invoice is created as a draft
                  </FieldDescription>
                </div>
              </Field>
            )}
          />
        )}
      </div>
    );
  },
);

CreateCampaignModalContent.displayName = "CreateCampaignModalContent";
