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
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCreateCreatorAction } from "@/features/organizations/actions";
import {
  type CreateCreatorInput,
  createCreatorSchema,
} from "@/features/organizations/schemas";
import { cn } from "@/lib/utils";

const PLATFORMS = [
  { value: "youtube", label: "YouTube" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "twitter", label: "Twitter/X" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "substack", label: "Substack" },
  { value: "other", label: "Other" },
] as const;

interface CreateCreatorModalContentProps {
  onSuccess?: () => void;
}

export const CreateCreatorModalContent = forwardRef(
  ({ onSuccess }: CreateCreatorModalContentProps, ref) => {
    const router = useRouter();
    const nameInputRef = useRef<HTMLInputElement>(null);
    const [isPlatformsOpen, setIsPlatformsOpen] = useState(false);

    const form = useForm<CreateCreatorInput>({
      resolver: zodResolver(createCreatorSchema),
      defaultValues: {
        name: "",
        slug: "",
        ownerEmail: "",
        ownerName: "",
        platformMetadata: [],
      },
    });

    const { fields, append, remove } = useFieldArray({
      control: form.control,
      name: "platformMetadata",
    });

    const { execute, status } = useAction(adminCreateCreatorAction, {
      onSuccess: () => {
        toast.success("Creator created successfully");
        onSuccess?.();
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create creator");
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
                placeholder="Creator name"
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
                  placeholder="jane@example.com"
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
                  placeholder="Jane Doe"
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
                placeholder="creator-slug"
                className="h-8 text-sm font-mono"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Collapsible
          open={isPlatformsOpen}
          onOpenChange={setIsPlatformsOpen}
          className="border rounded-lg overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-between h-9 px-3 text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-none"
            >
              <span>
                Platforms (optional)
                {fields.length > 0 && ` — ${fields.length}`}
              </span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  isPlatformsOpen && "rotate-180",
                )}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="px-3 pb-3 border-t space-y-3">
            {fields.map((field, index) => (
              <div key={field.id} className="flex gap-2 items-end pt-3">
                <Controller
                  name={`platformMetadata.${index}.platform`}
                  control={form.control}
                  render={({ field: selectField }) => (
                    <Field className="gap-1.5 flex-1">
                      {index === 0 && (
                        <FieldLabel className="text-xs text-muted-foreground">
                          Platform
                        </FieldLabel>
                      )}
                      <Select
                        value={selectField.value}
                        onValueChange={selectField.onChange}
                      >
                        <SelectTrigger className="h-8 text-sm">
                          <SelectValue placeholder="Select..." />
                        </SelectTrigger>
                        <SelectContent>
                          {PLATFORMS.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                              {p.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
                <Controller
                  name={`platformMetadata.${index}.followerCount`}
                  control={form.control}
                  render={({ field: numField, fieldState }) => (
                    <Field
                      data-invalid={fieldState.invalid}
                      className="gap-1.5 flex-1"
                    >
                      {index === 0 && (
                        <FieldLabel className="text-xs text-muted-foreground">
                          Followers
                        </FieldLabel>
                      )}
                      <Input
                        type="number"
                        value={numField.value ?? ""}
                        onChange={(e) =>
                          numField.onChange(
                            e.target.value ? Number(e.target.value) : 0,
                          )
                        }
                        placeholder="0"
                        className="h-8 text-sm"
                      />
                    </Field>
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  onClick={() => remove(index)}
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
              onClick={() => append({ platform: "youtube", followerCount: 0 })}
            >
              <Plus className="size-3 mr-1" />
              Add Platform
            </Button>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  },
);

CreateCreatorModalContent.displayName = "CreateCreatorModalContent";
