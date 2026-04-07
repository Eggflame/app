/* eslint-disable @next/next/no-img-element */
"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import FacebookIcon from "@/components/shared/icons/facebook.svg";
import InstagramIcon from "@/components/shared/icons/instagram.svg";
import SubstackIcon from "@/components/shared/icons/substack.svg";
import TiktokIcon from "@/components/shared/icons/tiktok.svg";
import XIcon from "@/components/shared/icons/x.svg";
import YoutubeIcon from "@/components/shared/icons/youtube.svg";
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
import { adminDeleteChannelAction } from "@/features/channels/actions";
import { AddChannelDialog } from "@/features/organizations/components/admin/add-channel-dialog";
import { EditChannelDialog } from "@/features/organizations/components/admin/edit-channel-dialog";

const platformIcons: Record<
  string,
  React.ComponentType<React.SVGProps<SVGSVGElement>>
> = {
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
    {
      onSuccess: () => {
        toast.success("Channel removed");
        router.refresh();
      },
      onError: () => {
        toast.error("Failed to remove channel");
      },
    },
  );

  async function handleDelete(channelId: string) {
    await deleteChannel({
      id: channelId,
      organizationId,
    });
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
          <Button type="button" size="sm">
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add Channel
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
              const Icon = platformIcons[key];
              const label = platformLabels[key] || channel.platform;

              return (
                <div
                  key={channel.id}
                  className="flex items-center justify-between rounded-lg border px-3 py-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 fill-primary-foreground" />
                    <div className="min-w-0">
                      <span className="text-sm font-medium">{label}</span>
                      <p className="text-xs text-muted-foreground truncate">
                        {channel.url || channel.handle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <EditChannelDialog
                      channelId={channel.id}
                      organizationId={organizationId}
                      platform={label}
                      handle={channel.handle}
                      url={channel.url}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-foreground h-7 w-7"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="sr-only">Edit channel</span>
                      </Button>
                    </EditChannelDialog>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive h-7 w-7"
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
                            The <strong>{label}</strong> channel will be
                            removed. This cannot be undone.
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
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
