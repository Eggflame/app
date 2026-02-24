"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  adminCreateChannelAction,
  adminDeleteChannelAction,
} from "@/actions/admin/channels";
import FacebookIcon from "@/components/icons/facebook.svg";
import InstagramIcon from "@/components/icons/instagram.svg";
import SubstackIcon from "@/components/icons/substack.svg";
import TiktokIcon from "@/components/icons/tiktok.svg";
import XIcon from "@/components/icons/x.svg";
import YoutubeIcon from "@/components/icons/youtube.svg";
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

interface Channel {
  id: string;
  platform: string;
  handle: string;
  url: string | null;
}

interface ChannelsCardProps {
  channels: Channel[];
  organizationId: string;
}

export function ChannelsCard({ channels, organizationId }: ChannelsCardProps) {
  const router = useRouter();

  // Build initial values from existing channels
  const channelMap = new Map(
    channels.map((ch) => [ch.platform.toLowerCase(), ch]),
  );

  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const platform of platforms) {
      const existing = channelMap.get(platform.key);
      initial[platform.key] = existing?.url || existing?.handle || "";
    }
    return initial;
  });

  // Track what was originally saved
  const [originalValues] = useState<Record<string, string>>(() => ({
    ...values,
  }));

  const isDirty = platforms.some(
    (p) => values[p.key] !== originalValues[p.key],
  );

  const { execute: createChannel, isPending: isCreating } = useAction(
    adminCreateChannelAction,
    {
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to save channel"),
    },
  );

  const { execute: deleteChannel, isPending: isDeleting } = useAction(
    adminDeleteChannelAction,
    {
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to remove channel"),
    },
  );

  const isSaving = isCreating || isDeleting;

  async function handleSave() {
    const promises: Promise<void>[] = [];

    for (const platform of platforms) {
      const newValue = values[platform.key].trim();
      const existing = channelMap.get(platform.key);

      if (newValue && !existing) {
        // Create new channel
        const isUrl = newValue.includes(".");
        promises.push(
          new Promise<void>((resolve) => {
            createChannel(
              {
                organizationId,
                platform: platform.key,
                handle: isUrl ? platform.key : newValue,
                url: isUrl
                  ? newValue.startsWith("http")
                    ? newValue
                    : `https://${newValue}`
                  : undefined,
              },
              { onSuccess: () => resolve(), onError: () => resolve() },
            );
          }),
        );
      } else if (!newValue && existing) {
        // Delete existing channel
        promises.push(
          new Promise<void>((resolve) => {
            deleteChannel(
              { id: existing.id, organizationId },
              { onSuccess: () => resolve(), onError: () => resolve() },
            );
          }),
        );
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
              value={values[platform.key]}
              onChange={(e) =>
                setValues((prev) => ({
                  ...prev,
                  [platform.key]: e.target.value,
                }))
              }
            />
          </InputGroup>
        ))}

        <Button
          onClick={handleSave}
          disabled={isSaving || !isDirty}
          className="w-fit"
        >
          {isSaving ? "Saving..." : "Save Changes"}
        </Button>
      </CardContent>
    </Card>
  );
}
