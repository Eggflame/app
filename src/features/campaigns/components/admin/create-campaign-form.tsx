"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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

const schema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
});

type FormValues = z.infer<typeof schema>;

interface CreateCampaignFormProps {
  brands: { id: string; name: string }[];
}

export function CreateCampaignForm({ brands }: CreateCampaignFormProps) {
  const router = useRouter();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      name: "",
      brief: "",
      referenceId: "",
      status: "draft",
      brandId: "",
    },
  });

  const { execute, status } = useAction(adminCreateCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign created successfully");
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
