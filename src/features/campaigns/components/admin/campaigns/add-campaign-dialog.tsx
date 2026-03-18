"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Field,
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { adminCreateCampaignAction } from "@/features/campaigns/actions/admin/campaigns";

const formSchema = z.object({
  brandId: z.string(),
  name: z.string().min(1, "Name is required"),
  budget: z.number().optional(),
  status: z.enum(["draft", "active", "completed"]).optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface AddCampaignDialogProps {
  /** The brand ID that owns the campaign */
  brandId: string;
  /** When adding from a creator page, pre-fill the creator */
  creatorId?: string;
  /** Available brands to select from (only needed when adding from creator page) */
  brands?: { id: string; name: string }[];
  children: React.ReactNode;
}

export function AddCampaignDialog({
  brandId,
  creatorId,
  brands,
  children,
}: AddCampaignDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      brandId,
      name: "",
      budget: undefined,
      status: "draft",
    },
  });

  const { executeAsync, isPending } = useAction(adminCreateCampaignAction);

  async function onSubmit(values: FormValues) {
    const effectiveBrandId = brands ? values.brandId : brandId;

    const result = await executeAsync({
      brandId: effectiveBrandId,
      name: values.name,
      budget: values.budget,
      status: values.status,
      creatorId,
    });

    if (result?.serverError) {
      toast.error(result.serverError || "Failed to create campaign");
    } else {
      toast.success("Campaign created");
      form.reset();
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>New Campaign</SheetTitle>
          <SheetDescription>Create a new campaign.</SheetDescription>
        </SheetHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4 px-4 flex-1"
        >
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Name</FieldLabel>
                  <Input placeholder="Campaign name" {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            {brands && brands.length > 0 && (
              <Controller
                control={form.control}
                name="brandId"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Brand</FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full">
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
            )}

            <Controller
              control={form.control}
              name="budget"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Budget (€)</FieldLabel>
                  <Input
                    type="number"
                    placeholder="0"
                    {...field}
                    value={field.value ?? ""}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value === "" ? undefined : e.target.value,
                      )
                    }
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="status"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Status</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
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
          </FieldGroup>
        </form>
        <SheetFooter>
          <Button onClick={form.handleSubmit(onSubmit)} disabled={isPending}>
            {isPending ? "Creating…" : "Create Campaign"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
