"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { createCampaignSchema } from "@/features/campaigns/schemas";

const adminCreateCampaignSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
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
        referenceId: "",
        brandId: "",
      },
    });

    const { execute, status } = useAction(adminCreateCampaignAction, {
      onSuccess: () => {
        toast.success("Campaign created successfully");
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
                placeholder="Describe the campaign goals and creative direction..."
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
            name="referenceId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Reference ID (optional)
                </FieldLabel>
                <Input
                  {...field}
                  value={field.value || ""}
                  placeholder="e.g. PO-2024-001"
                  className="h-8 text-sm font-mono"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </div>
      </div>
    );
  },
);

CreateCampaignModalContent.displayName = "CreateCampaignModalContent";
