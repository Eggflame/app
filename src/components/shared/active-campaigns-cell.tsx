import { cn } from "@/lib/utils";

export function ActiveCampaignsCell({ count }: { count: number }) {
  return (
    <span
      className={cn(
        "tabular-nums",
        count === 0 ? "text-muted-foreground/60" : "text-muted-foreground",
      )}
    >
      {`${count} active`}
    </span>
  );
}
