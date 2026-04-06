"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Calendar, Euro, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCreateInvoiceAction } from "@/features/invoices/actions";
import {
  type CreateInvoiceInput,
  createInvoiceSchema,
} from "@/features/invoices/schemas";

interface CreateInvoiceModalContentProps {
  onSuccess?: () => void;
  createMore?: boolean;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
  };
}

export const CreateInvoiceModalContent = forwardRef(
  (
    { onSuccess, createMore, entityOptions }: CreateInvoiceModalContentProps,
    ref,
  ) => {
    const router = useRouter();
    const descriptionInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<CreateInvoiceInput>({
      resolver: zodResolver(
        createInvoiceSchema,
      ) as Resolver<CreateInvoiceInput>,
      defaultValues: {
        brandId: "",
        creatorId: "",
        amount: 0,
        description: "",
      },
    });

    const { execute, status } = useAction(adminCreateInvoiceAction, {
      onSuccess: () => {
        toast.success("Invoice created successfully");
        if (createMore) {
          form.reset();
          descriptionInputRef.current?.focus();
        } else {
          onSuccess?.();
          router.refresh();
        }
      },
      onError: (error) => {
        toast.error("Failed to create invoice");
      },
    });

    useEffect(() => {
      descriptionInputRef.current?.focus();
    }, []);

    useImperativeHandle(ref, () => ({
      submit: () => form.handleSubmit((values) => execute(values as any))(),
      isPending: status === "executing",
    }));

    return (
      <div className="space-y-6">
        {/* Description Input (Primary for Invoices) */}
        <div className="space-y-1">
          <input
            {...form.register("description")}
            placeholder="Invoice description..."
            ref={(e) => {
              form.register("description").ref(e);
              descriptionInputRef.current = e;
            }}
            className="w-full bg-transparent text-2xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/50 outline-none"
          />
          <FieldError errors={[form.formState.errors.description]} />
        </div>

        {/* Amount & Shared info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 pt-4 border-t">
          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Euro className="size-3" />
              <span>AMOUNT (€)</span>
            </div>
            <Input
              type="number"
              {...form.register("amount", { valueAsNumber: true })}
              placeholder="0.00"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.amount]} />
          </Field>

          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Building2 className="size-3" />
              <span>BRAND</span>
            </div>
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
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <User className="size-3" />
              <span>CREATOR</span>
            </div>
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

          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Calendar className="size-3" />
              <span>DUE DATE (OPTIONAL)</span>
            </div>
            <Input
              type="date"
              {...form.register("dueDate")}
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.dueDate]} />
          </Field>
        </div>
      </div>
    );
  },
);

CreateInvoiceModalContent.displayName = "CreateInvoiceModalContent";
