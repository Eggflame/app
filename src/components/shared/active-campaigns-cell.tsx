import { Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";

export function ActiveCampaignsCell({ count }: { count: number }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        count === 0 ? "text-muted-foreground/50" : "text-muted-foreground",
      )}
    >
      <Megaphone aria-hidden className="size-3" />
      {count} active
    </span>
  );
}
