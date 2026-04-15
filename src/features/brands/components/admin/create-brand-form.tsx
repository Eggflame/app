"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminCreateBrandAction } from "@/features/organizations/actions";
import {
  type CreateBrandInput,
  createBrandSchema,
} from "@/features/organizations/schemas";

export function CreateBrandForm() {
  const router = useRouter();
  const form = useForm<CreateBrandInput>({
    resolver: zodResolver(createBrandSchema),
    defaultValues: {
      name: "",
      slug: "",
      ownerEmail: "",
      ownerName: "",
      billingAddress: undefined,
      taxId: "",
      paymentTerms: 30,
    },
  });

  const { execute, status } = useAction(adminCreateBrandAction, {
    onSuccess: () => {
      toast.success("Brand created successfully");
      router.push("/admin/brands");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create brand");
    },
  });

  function onSubmit(values: CreateBrandInput) {
    execute(values);
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <FieldSet>
        <FieldGroup>
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Company Name</FieldLabel>
                  <Input
                    {...field}
                    placeholder="Acme Corp"
                    onChange={(e) => {
                      field.onChange(e);
                      const slug = e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/(^-|-$)+/g, "");
                      form.setValue("slug", slug);
                    }}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="slug"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Slug</FieldLabel>
                  <Input {...field} placeholder="acme-corp" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="ownerName"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Owner Name</FieldLabel>
                  <Input {...field} placeholder="John Doe" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="ownerEmail"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Owner Email</FieldLabel>
                  <Input {...field} placeholder="john@example.com" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <hr className="my-2" />
          <h3 className="text-sm font-medium">Billing Information</h3>

          <Controller
            control={form.control}
            name="billingAddress.line1"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Address Line 1</FieldLabel>
                <Input {...field} placeholder="123 Main Street" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            control={form.control}
            name="billingAddress.line2"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Address Line 2</FieldLabel>
                <Input {...field} placeholder="Suite 100" />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="billingAddress.city"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>City</FieldLabel>
                  <Input {...field} placeholder="New York" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.state"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>State / Province</FieldLabel>
                  <Input {...field} placeholder="NY" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="billingAddress.postalCode"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Postal Code</FieldLabel>
                  <Input {...field} placeholder="10001" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="billingAddress.country"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Country</FieldLabel>
                  <Input {...field} placeholder="US" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={form.control}
              name="taxId"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Tax ID</FieldLabel>
                  <Input {...field} placeholder="Tax ID" />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="paymentTerms"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel>Payment Terms (days)</FieldLabel>
                  <Input
                    type="number"
                    value={field.value}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value ? Number(e.target.value) : 30,
                      )
                    }
                    placeholder="30"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>

          <Button
            type="submit"
            disabled={status === "executing"}
            className="w-fit"
            size="lg"
          >
            {status === "executing" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              "Add Brand"
            )}
          </Button>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
