import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";

interface EntityHeaderProps {
  id: string;
  name: string;
  slug: string;
  type: string;
  createdAt: Date | string;
}

export function EntityHeader({
  name,
  slug,
  type,
  createdAt,
}: EntityHeaderProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted border border-border/60">
        <span className="text-sm font-semibold text-muted-foreground">
          {name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
          <Badge variant="outline">{type}</Badge>
        </div>
        <p className="text-muted-foreground text-sm mt-0.5">
          /{slug} · {format(new Date(createdAt), "MMM d, yyyy")}
        </p>
      </div>
    </div>
  );
}
