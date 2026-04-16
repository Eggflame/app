"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateBrandAction } from "@/features/organizations/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/organizations/schemas";
import { cn } from "@/lib/utils";

interface CreateBrandModalContentProps {
  onSuccess?: () => void;
}

export const CreateBrandModalContent = forwardRef<
  { submit: () => void; isPending: boolean },
  CreateBrandModalContentProps
>(({ onSuccess }, ref) => {
    const router = useRouter();
    const [isBillingOpen, setIsBillingOpen] = useState(false);
    const nameInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<CreateBrandInput>({
      resolver: zodResolver(createBrandSchema),
      defaultValues: {
        name: "",
        slug: "",
        ownerEmail: "",
        ownerName: "",
        paymentTerms: 30,
      },
    });

    const { execute, status } = useAction(adminCreateBrandAction, {
      onSuccess: () => {
        toast.success("Brand created successfully");
        onSuccess?.();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create brand");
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
                placeholder="Brand name"
                className="w-full bg-transparent text-xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/40 outline-none"
                onChange={(e) => {
                  field.onChange(e);
                  const slug = e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/(^-|-$)+/g, "");
                  form.setValue("slug", slug, { shouldValidate: true });
                }}
              />
              <FieldError errors={[fieldState.error]} />
            </div>
          )}
        />

        <div className="grid grid-cols-2 gap-3">
          <Controller
            name="ownerEmail"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Email
                </FieldLabel>
                <Input
                  {...field}
                  type="email"
                  placeholder="john@example.com"
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="ownerName"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <FieldLabel className="text-xs text-muted-foreground">
                  Owner
                </FieldLabel>
                <Input
                  {...field}
                  placeholder="John Doe"
                  className="h-8 text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </div>

        <Controller
          name="slug"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Slug
              </FieldLabel>
              <Input
                {...field}
                placeholder="brand-slug"
                className="h-8 text-sm font-mono"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Controller
          name="paymentTerms"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">
                Payment Terms (days)
              </FieldLabel>
              <Input
                type="number"
                value={field.value ?? ""}
                onChange={(e) =>
                  field.onChange(
                    e.target.value ? Number(e.target.value) : undefined,
                  )
                }
                placeholder="e.g. 30"
                className="h-8 text-sm"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Collapsible
          open={isBillingOpen}
          onOpenChange={setIsBillingOpen}
          className="border rounded-lg overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-between h-9 px-3 text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-none"
            >
              <span>Billing Information (optional)</span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  isBillingOpen && "rotate-180",
                )}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="px-3 pb-3 border-t space-y-3">
            <Controller
              name="billingAddress.line1"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field
                  data-invalid={fieldState.invalid}
                  className="gap-1.5 pt-3"
                >
                  <FieldLabel className="text-xs text-muted-foreground">
                    Address
                  </FieldLabel>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    placeholder="123 Main St"
                    className="h-8 text-sm"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <div className="grid grid-cols-2 gap-3">
              <Controller
                name="billingAddress.city"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      City
                    </FieldLabel>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder="New York"
                      className="h-8 text-sm"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                name="billingAddress.postalCode"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Postal Code
                    </FieldLabel>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder="10001"
                      className="h-8 text-sm"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Controller
                name="billingAddress.country"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Country
                    </FieldLabel>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder="US"
                      className="h-8 text-sm"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                name="taxId"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} className="gap-1.5">
                    <FieldLabel className="text-xs text-muted-foreground">
                      Tax ID
                    </FieldLabel>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder="Tax ID"
                      className="h-8 text-sm"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  });

CreateBrandModalContent.displayName = "CreateBrandModalContent";
