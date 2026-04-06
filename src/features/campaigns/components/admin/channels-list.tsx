"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import FacebookIcon from "@/components/shared/icons/facebook.svg";
import InstagramIcon from "@/components/shared/icons/instagram.svg";
import SubstackIcon from "@/components/shared/icons/substack.svg";
import TiktokIcon from "@/components/shared/icons/tiktok.svg";
import XIcon from "@/components/shared/icons/x.svg";
import YoutubeIcon from "@/components/shared/icons/youtube.svg";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  adminCreateChannelAction,
  adminDeleteChannelAction,
} from "@/features/channels/actions";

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

const channelsSchema = z.object({
  youtube: z.string(),
  instagram: z.string(),
  tiktok: z.string(),
  twitter: z.string(),
  substack: z.string(),
  facebook: z.string(),
});

type FormValues = z.infer<typeof channelsSchema>;

interface Channel {
  id: string;
  platform: string;
  handle: string | null;
  url: string | null;
}

interface ChannelsCardProps {
  channels: Channel[];
  organizationId: string;
}

export function ChannelsCard({ channels, organizationId }: ChannelsCardProps) {
  const router = useRouter();

  const channelMap = new Map(
    channels.map((ch) => [ch.platform.toLowerCase(), ch]),
  );

  const defaultValues: FormValues = {
    youtube: "",
    instagram: "",
    tiktok: "",
    twitter: "",
    substack: "",
    facebook: "",
  };

  for (const platform of platforms) {
    const existing = channelMap.get(platform.key);
    defaultValues[platform.key as keyof FormValues] =
      existing?.url || existing?.handle || "";
  }

  const form = useForm<FormValues>({
    resolver: zodResolver(channelsSchema),
    defaultValues,
  });

  const { executeAsync: createChannel, isPending: isCreating } = useAction(
    adminCreateChannelAction,
    {
      onError: () => toast.error("Failed to save channel"),
    },
  );

  const { executeAsync: deleteChannel, isPending: isDeleting } = useAction(
    adminDeleteChannelAction,
    {
      onError: () => toast.error("Failed to remove channel"),
    },
  );

  const isSaving = isCreating || isDeleting;

  async function onSubmit(values: FormValues) {
    const promises: Promise<unknown>[] = [];

    for (const platform of platforms) {
      const newValue = values[platform.key as keyof FormValues].trim();
      const existing = channelMap.get(platform.key);

      if (newValue && !existing) {
        const isUrl = newValue.includes(".");
        promises.push(
          createChannel({
            organizationId,
            platform: platform.key,
            handle: isUrl ? platform.key : newValue,
            url: isUrl
              ? newValue.startsWith("http")
                ? newValue
                : `https://${newValue}`
              : undefined,
          }),
        );
      } else if (!newValue && existing) {
        promises.push(deleteChannel({ id: existing.id, organizationId }));
      }
      // TODO: Update existing channel if value changed but still non-empty
    }

    await Promise.all(promises);
    toast.success("Channels updated");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Channels</CardTitle>
        <CardDescription>
          Add social media and content channels.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {platforms.map((platform) => (
          <Controller
            key={platform.key}
            control={form.control}
            name={platform.key as keyof FormValues}
            render={({ field }) => (
              <InputGroup>
                <InputGroupAddon>
                  {/* biome-ignore lint/performance/noImgElement: decorative icon in form input */}
                  <img
                    src={platform.icon.src}
                    alt={platform.label}
                    className="h-4 w-4 dark:invert"
                  />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder={platform.placeholder}
                  {...field}
                />
              </InputGroup>
            )}
          />
        ))}

        <Button
          onClick={form.handleSubmit(onSubmit)}
          disabled={isSaving || !form.formState.isDirty}
          className="w-fit"
        >
          {isSaving ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            "Save Changes"
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
