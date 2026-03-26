"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Mail, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateBrandAction } from "@/features/organizations/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/organizations/schema";
import { cn } from "@/lib/utils";

interface CreateBrandModalContentProps {
  onSuccess?: () => void;
  createMore?: boolean;
}

export const CreateBrandModalContent = forwardRef(
  ({ onSuccess, createMore }: CreateBrandModalContentProps, ref) => {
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
        billingAddress: {
          line1: "",
          line2: "",
          city: "",
          state: "",
          postalCode: "",
          country: "US",
        },
        taxId: "",
      },
    });

    const { execute, status } = useAction(adminCreateBrandAction, {
      onSuccess: () => {
        toast.success("Brand created successfully");
        if (createMore) {
          form.reset();
          nameInputRef.current?.focus();
        } else {
          onSuccess?.();
          router.refresh();
        }
      },
      onError: (error) => {
        toast.error(error.error.serverError || "Failed to create brand");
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
      <div className="space-y-6">
        {/* Name Input */}
        <div className="space-y-1">
          <input
            {...form.register("name")}
            placeholder="Brand name"
            ref={(e) => {
              form.register("name").ref(e);
              nameInputRef.current = e;
            }}
            className="w-full bg-transparent text-2xl font-semibold border-0 shadow-none focus-visible:ring-0 px-0 placeholder:text-muted-foreground/50 outline-none"
            onChange={(e) => {
              form.register("name").onChange(e);
              const slug = e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/(^-|-$)+/g, "");
              form.setValue("slug", slug, { shouldValidate: true });
            }}
          />
          <FieldError errors={[form.formState.errors.name]} />
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <Mail className="size-3" />
              <span>OWNER EMAIL</span>
            </div>
            <Input
              {...form.register("ownerEmail")}
              placeholder="john@example.com"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.ownerEmail]} />
          </Field>

          <Field>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
              <User className="size-3" />
              <span>OWNER NAME</span>
            </div>
            <Input
              {...form.register("ownerName")}
              placeholder="John Doe"
              className="h-8 text-sm"
            />
            <FieldError errors={[form.formState.errors.ownerName]} />
          </Field>
        </div>

        {/* Slug (Optional visible but compact) */}
        <Field>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5">
            <span>SLUG</span>
          </div>
          <Input
            {...form.register("slug")}
            placeholder="brand-slug"
            className="h-8 text-sm font-mono bg-muted/20"
          />
          <FieldError errors={[form.formState.errors.slug]} />
        </Field>

        {/* Billing Information (Collapsible) */}
        <Collapsible
          open={isBillingOpen}
          onOpenChange={setIsBillingOpen}
          className="border rounded-lg overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-between h-10 px-4 text-sm font-medium hover:bg-muted/50 transition-none"
            >
              <span>Billing Information</span>
              <ChevronDown
                className={cn(
                  "size-4 transition-transform duration-200",
                  isBillingOpen && "rotate-180",
                )}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="p-4 border-t bg-muted/5">
            <FieldGroup>
              <Field>
                <FieldLabel>Address Line 1</FieldLabel>
                <Input
                  {...form.register("billingAddress.line1")}
                  placeholder="123 Main St"
                />
                <FieldError
                  errors={[form.formState.errors.billingAddress?.line1]}
                />
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field>
                  <FieldLabel>City</FieldLabel>
                  <Input
                    {...form.register("billingAddress.city")}
                    placeholder="New York"
                  />
                  <FieldError
                    errors={[form.formState.errors.billingAddress?.city]}
                  />
                </Field>
                <Field>
                  <FieldLabel>Postal Code</FieldLabel>
                  <Input
                    {...form.register("billingAddress.postalCode")}
                    placeholder="10001"
                  />
                  <FieldError
                    errors={[form.formState.errors.billingAddress?.postalCode]}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Field>
                  <FieldLabel>Country</FieldLabel>
                  <Input
                    {...form.register("billingAddress.country")}
                    placeholder="US"
                  />
                  <FieldError
                    errors={[form.formState.errors.billingAddress?.country]}
                  />
                </Field>
                <Field>
                  <FieldLabel>Tax ID</FieldLabel>
                  <Input {...form.register("taxId")} placeholder="Tax ID" />
                  <FieldError errors={[form.formState.errors.taxId]} />
                </Field>
              </div>
            </FieldGroup>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  },
);

CreateBrandModalContent.displayName = "CreateBrandModalContent";
