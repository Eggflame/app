"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { adminCreateChannelAction } from "@/features/channels/actions/admin";

const platforms = [
  { key: "youtube", label: "YouTube" },
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
  { key: "twitter", label: "Twitter / X" },
  { key: "substack", label: "Substack" },
  { key: "facebook", label: "Facebook" },
];

interface AddChannelDialogProps {
  organizationId: string;
  existingPlatforms: string[];
  children: React.ReactNode;
}

export function AddChannelDialog({
  organizationId,
  existingPlatforms,
  children,
}: AddChannelDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState("");
  const [handle, setHandle] = useState("");
  const [url, setUrl] = useState("");

  const availablePlatforms = platforms.filter(
    (p) => !existingPlatforms.includes(p.key),
  );

  const { executeAsync, isPending } = useAction(adminCreateChannelAction);

  function reset() {
    setPlatform("");
    setHandle("");
    setUrl("");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!platform || !handle) return;

    const result = await executeAsync({
      organizationId,
      platform,
      handle,
      url: url.trim()
        ? url.startsWith("http")
          ? url
          : `https://${url}`
        : undefined,
    });

    if (result?.serverError) {
      toast.error(result.serverError || "Failed to add channel");
    } else {
      toast.success("Channel added");
      reset();
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Add Channel</SheetTitle>
          <SheetDescription>
            Add a social media or content channel.
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 flex-1">
          <div className="space-y-2">
            <Label>Platform</Label>
            <Select value={platform} onValueChange={setPlatform}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select platform" />
              </SelectTrigger>
              <SelectContent>
                {availablePlatforms.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Handle</Label>
            <Input
              placeholder="@username or handle"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>URL (optional)</Label>
            <Input
              placeholder="https://..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
        </form>
        <SheetFooter>
          <Button
            onClick={onSubmit}
            disabled={isPending || !platform || !handle}
          >
            {isPending ? "Adding…" : "Add Channel"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
