/* eslint-disable @next/next/no-img-element */
"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import FacebookIcon from "@/components/icons/facebook.svg";
import InstagramIcon from "@/components/icons/instagram.svg";
import SubstackIcon from "@/components/icons/substack.svg";
import TiktokIcon from "@/components/icons/tiktok.svg";
import XIcon from "@/components/icons/x.svg";
import YoutubeIcon from "@/components/icons/youtube.svg";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { adminDeleteChannelAction } from "@/features/channels/actions/admin";
import { AddChannelDialog } from "@/features/organizations/components/admin/organizations/add-channel-dialog";

const platformIcons: Record<string, { src: string }> = {
  youtube: YoutubeIcon,
  instagram: InstagramIcon,
  tiktok: TiktokIcon,
  twitter: XIcon,
  substack: SubstackIcon,
  facebook: FacebookIcon,
};

const platformLabels: Record<string, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  twitter: "X",
  substack: "Substack",
  facebook: "Facebook",
};

interface Channel {
  id: string;
  platform: string;
  handle: string | null;
  url: string | null;
}

interface ChannelsCardProps {
  organizationId: string;
  channels: Channel[];
}

export function ChannelsCard({ organizationId, channels }: ChannelsCardProps) {
  const router = useRouter();

  const { executeAsync: deleteChannel, isPending: isDeleting } = useAction(
    adminDeleteChannelAction,
  );

  async function handleDelete(channelId: string) {
    const result = await deleteChannel({
      id: channelId,
      organizationId,
    });

    if (result?.serverError) {
      toast.error(result.serverError || "Failed to remove channel");
    } else {
      toast.success("Channel removed");
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Channels</CardTitle>
          <CardDescription>Social media and content channels.</CardDescription>
        </div>
        <AddChannelDialog
          organizationId={organizationId}
          existingPlatforms={channels.map((ch) => ch.platform.toLowerCase())}
        >
          <Button type="button" variant="outline" size="sm">
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add
          </Button>
        </AddChannelDialog>
      </CardHeader>
      <CardContent>
        {channels.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No channels added yet.
          </p>
        ) : (
          <div className="space-y-2">
            {channels.map((channel) => {
              const key = channel.platform.toLowerCase();
              const icon = platformIcons[key];
              const label = platformLabels[key] || channel.platform;

              return (
                <div
                  key={channel.id}
                  className="flex items-center justify-between rounded-lg border px-3 py-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {icon && (
                      <img
                        src={icon.src}
                        alt={label}
                        className="h-4 w-4 shrink-0 dark:invert"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="text-sm font-medium">{label}</span>
                      <p className="text-xs text-muted-foreground truncate">
                        {channel.url || channel.handle}
                      </p>
                    </div>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive h-7 w-7 shrink-0"
                        disabled={isDeleting}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="sr-only">Remove channel</span>
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent size="sm">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove channel?</AlertDialogTitle>
                        <AlertDialogDescription>
                          The <strong>{label}</strong> channel will be removed.
                          This cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => handleDelete(channel.id)}
                        >
                          Remove
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
