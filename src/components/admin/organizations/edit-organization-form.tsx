"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  adminCreateChannelAction,
  adminDeleteChannelAction,
} from "@/actions/admin/channels";
import { adminUpdateOrganizationAction } from "@/actions/admin/organizations";
import FacebookIcon from "@/components/icons/facebook.svg";
import InstagramIcon from "@/components/icons/instagram.svg";
import SubstackIcon from "@/components/icons/substack.svg";
import TiktokIcon from "@/components/icons/tiktok.svg";
import XIcon from "@/components/icons/x.svg";
import YoutubeIcon from "@/components/icons/youtube.svg";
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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";

/* eslint-disable @next/next/no-img-element */

interface PlatformConfig {
  key: string;
  label: string;
  icon: { src: string };
  placeholder: string;
}

const platforms: PlatformConfig[] = [
  {
    key: "youtube",
    label: "YouTube",
    icon: YoutubeIcon,
    placeholder: "youtube.com/@channel",
  },
  {
    key: "instagram",
    label: "Instagram",
    icon: InstagramIcon,
    placeholder: "instagram.com/handle",
  },
  {
    key: "tiktok",
    label: "TikTok",
    icon: TiktokIcon,
    placeholder: "tiktok.com/@handle",
  },
  {
    key: "twitter",
    label: "Twitter / X",
    icon: XIcon,
    placeholder: "x.com/handle",
  },
  {
    key: "substack",
    label: "Substack",
    icon: SubstackIcon,
    placeholder: "name.substack.com",
  },
  {
    key: "facebook",
    label: "Facebook",
    icon: FacebookIcon,
    placeholder: "facebook.com/page",
  },
];

export interface Channel {
  id: string;
  platform: string;
  handle: string;
  url: string | null;
}

const schema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

type FormValues = z.infer<typeof schema>;

interface EditOrganizationFormProps {
  initialData: {
    id: string;
    name: string;
    slug: string;
    type: string;
  };
  channels?: Channel[];
}

export function EditOrganizationForm({
  initialData,
  channels,
}: EditOrganizationFormProps) {
  const router = useRouter();

  // Org Form Setup
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      id: initialData.id,
      name: initialData.name,
      slug: initialData.slug,
    },
  });

  const { executeAsync: updateOrg, status: orgStatus } = useAction(
    adminUpdateOrganizationAction,
  );

  // Channels Setup
  const channelMap = new Map(
    (channels || []).map((ch) => [ch.platform.toLowerCase(), ch]),
  );

  const [channelValues, setChannelValues] = useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {};
      for (const platform of platforms) {
        const existing = channelMap.get(platform.key);
        initial[platform.key] = existing?.url || existing?.handle || "";
      }
      return initial;
    },
  );

  const [originalChannelValues, setOriginalChannelValues] = useState<
    Record<string, string>
  >(() => ({
    ...channelValues,
  }));

  const isChannelsDirty = platforms.some(
    (p) => channelValues[p.key] !== originalChannelValues[p.key],
  );

  const { executeAsync: createChannel, isPending: isCreating } = useAction(
    adminCreateChannelAction,
  );

  const { executeAsync: deleteChannel, isPending: isDeleting } = useAction(
    adminDeleteChannelAction,
  );

  const isOrgSubmitting = orgStatus === "executing";
  const isChannelsSubmitting = isCreating || isDeleting;
  const isSubmitting = isOrgSubmitting || isChannelsSubmitting;

  const isOrgDirty = form.formState.isDirty;
  const isValid = form.formState.isValid;
  const isOverallDirty = isOrgDirty || isChannelsDirty;

  async function onSubmit(values: FormValues) {
    const promises: Promise<unknown>[] = [];
    let hasError = false;
    let orgSuccess = false;

    // Org save
    if (isOrgDirty) {
      promises.push(
        updateOrg(values).then((result) => {
          if (result?.serverError || result?.validationErrors) {
            hasError = true;
            toast.error(result.serverError || "Failed to update organization");
          } else {
            orgSuccess = true;
          }
        }),
      );
    }

    // Channels save
    if (isChannelsDirty && channels) {
      for (const platform of platforms) {
        const newValue = channelValues[platform.key].trim();
        const existing = channelMap.get(platform.key);

        if (newValue && !existing) {
          const isUrl = newValue.includes(".");
          promises.push(
            createChannel({
              organizationId: initialData.id,
              platform: platform.key,
              handle: isUrl ? platform.key : newValue,
              url: isUrl
                ? newValue.startsWith("http")
                  ? newValue
                  : `https://${newValue}`
                : undefined,
            }).then((result) => {
              if (result?.serverError) {
                hasError = true;
                toast.error(
                  result.serverError ||
                    `Failed to add ${platform.label} channel`,
                );
              }
            }),
          );
        } else if (!newValue && existing) {
          promises.push(
            deleteChannel({
              id: existing.id,
              organizationId: initialData.id,
            }).then((result) => {
              if (result?.serverError) {
                hasError = true;
                toast.error(
                  result.serverError ||
                    `Failed to remove ${platform.label} channel`,
                );
              }
            }),
          );
        }
      }
    }

    await Promise.all(promises);

    if (!hasError) {
      if (orgSuccess) {
        form.reset(values); // Reset dirty state
      }
      if (isChannelsDirty && channels) {
        setOriginalChannelValues({ ...channelValues });
      }
      if (isOrgDirty || isChannelsDirty) {
        toast.success("Changes saved successfully");
      }
      router.refresh();
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <FieldSet>
        <FieldGroup>
          <div className="space-y-6">
            {/* Details Section */}
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium leading-none tracking-tight">
                  {initialData.type.charAt(0).toUpperCase() +
                    initialData.type.slice(1)}{" "}
                  Profile
                </h3>
                <p className="text-sm text-muted-foreground mt-1.5">
                  Update {initialData.type} name and slug.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Controller
                  control={form.control}
                  name="name"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>Name</FieldLabel>
                      <Input {...field} placeholder="Organization name" />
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
                      <Input {...field} placeholder="organization-slug" />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </div>
            </div>

            {/* Channels Section (if channels exist) */}
            {channels && (
              <>
                <Separator />
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-medium leading-none tracking-tight">
                      Channels
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1.5">
                      Add social media and content channels.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {platforms.map((platform) => (
                      <InputGroup key={platform.key}>
                        <InputGroupAddon>
                          <img
                            src={platform.icon.src}
                            alt={platform.label}
                            className="h-4 w-4 dark:invert"
                          />
                        </InputGroupAddon>
                        <InputGroupInput
                          placeholder={platform.placeholder}
                          value={channelValues[platform.key]}
                          onChange={(e) =>
                            setChannelValues((prev) => ({
                              ...prev,
                              [platform.key]: e.target.value,
                            }))
                          }
                        />
                      </InputGroup>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              disabled={!isValid || isSubmitting || !isOverallDirty}
              className="w-fit"
            >
              {isSubmitting ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
