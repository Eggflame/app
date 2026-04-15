"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Controller,
  type Resolver,
  useFieldArray,
  useForm,
} from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { adminCreateCampaignAction } from "@/features/campaigns/actions";
import { createCampaignSchema } from "@/features/campaigns/schemas";
import { cn } from "@/lib/utils";

const NO_CREATOR = "__none__";

const adminCreateCampaignSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
});

type AdminCreateCampaignInput = z.infer<typeof adminCreateCampaignSchema>;

interface CreateCampaignModalContentProps {
  onSuccess?: () => void;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
    verifiedCreators: { id: string; name: string }[];
    campaigns: { id: string; name: string }[];
  };
}

export const CreateCampaignModalContent = forwardRef(
  ({ onSuccess, entityOptions }: CreateCampaignModalContentProps, ref) => {
    const router = useRouter();
    const nameInputRef = useRef<HTMLInputElement>(null);
    const [isLineItemsOpen, setIsLineItemsOpen] = useState(false);

    const form = useForm<AdminCreateCampaignInput>({
      resolver: zodResolver(
        adminCreateCampaignSchema,
      ) as Resolver<AdminCreateCampaignInput>,
      defaultValues: {
        name: "",
        brief: "",
        referenceId: "",
        brandId: "",
        status: "draft",
        lineItems: [],
      },
    });

    const { fields, append, remove } = useFieldArray({
      control: form.control,
      name: "lineItems",
    });

    const hasLineItems = fields.length > 0;

    function handleRemoveLineItem(index: number) {
      remove(index);
      if (fields.length <= 1) {
        form.setValue("status", "draft");
      }
    }

    const { execute, status } = useAction(adminCreateCampaignAction, {
      onSuccess: () => {
        toast.success("Campaign created successfully");
        onSuccess?.();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create campaign");
      },
    });

    useEffect(() => {
      nameInputRef.current?.focus();
    }, []);

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit((values) => execute(values))(),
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

        <Controller
          name="status"
          control={form.control}
          render={({ field }) => (
            <div className="flex items-center justify-between pt-3 border-t">
              <div className="space-y-0.5">
                <Label htmlFor="auto-activate" className="text-sm font-medium">
                  Auto-activate
                </Label>
                <p className="text-xs text-muted-foreground">
                  Skip draft and activate the campaign immediately
                </p>
              </div>
              <Switch
                id="auto-activate"
                checked={field.value === "active"}
                disabled={!hasLineItems}
                onCheckedChange={(checked) =>
                  field.onChange(checked ? "active" : "draft")
                }
              />
            </div>
          )}
        />

        <Collapsible
          open={isLineItemsOpen}
          onOpenChange={setIsLineItemsOpen}
          className="border rounded-lg overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-between h-9 px-3 text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-none"
            >
              <span>
                Line Items (optional)
                {fields.length > 0 && ` — ${fields.length}`}
              </span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  isLineItemsOpen && "rotate-180",
                )}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="px-3 pb-3 border-t space-y-3">
            {fields.map((field, index) => (
              <div key={field.id} className="flex gap-2 items-end pt-3">
                <Controller
                  name={`lineItems.${index}.description`}
                  control={form.control}
                  render={({ field: descField, fieldState }) => (
                    <Field
                      data-invalid={fieldState.invalid}
                      className="gap-1.5 flex-[2]"
                    >
                      {index === 0 && (
                        <FieldLabel className="text-xs text-muted-foreground">
                          Description
                        </FieldLabel>
                      )}
                      <Input
                        {...descField}
                        placeholder="e.g. Video production"
                        className="h-8 text-sm"
                      />
                    </Field>
                  )}
                />
                <Controller
                  name={`lineItems.${index}.amount`}
                  control={form.control}
                  render={({ field: amountField, fieldState }) => (
                    <Field
                      data-invalid={fieldState.invalid}
                      className="gap-1.5 flex-1"
                    >
                      {index === 0 && (
                        <FieldLabel className="text-xs text-muted-foreground">
                          Amount (EUR)
                        </FieldLabel>
                      )}
                      <Input
                        type="number"
                        step="0.01"
                        value={amountField.value}
                        onChange={(e) =>
                          amountField.onChange(
                            e.target.value ? Number(e.target.value) : 0,
                          )
                        }
                        placeholder="0.00"
                        className="h-8 text-sm"
                      />
                    </Field>
                  )}
                />
                <Controller
                  name={`lineItems.${index}.creatorId`}
                  control={form.control}
                  render={({ field: creatorField }) => (
                    <Field className="gap-1.5 flex-1">
                      {index === 0 && (
                        <FieldLabel className="text-xs text-muted-foreground">
                          Creator
                        </FieldLabel>
                      )}
                      <Select
                        value={creatorField.value ?? NO_CREATOR}
                        onValueChange={(v) =>
                          creatorField.onChange(v === NO_CREATOR ? null : v)
                        }
                      >
                        <SelectTrigger className="h-8 text-sm">
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_CREATOR}>None (fee)</SelectItem>
                          {entityOptions.verifiedCreators.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  onClick={() => handleRemoveLineItem(index)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full mt-2 h-7 text-xs"
              onClick={() =>
                append({ description: "", amount: 0, creatorId: null })
              }
            >
              <Plus className="size-3 mr-1" />
              Add Line Item
            </Button>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  },
);

CreateCampaignModalContent.displayName = "CreateCampaignModalContent";
