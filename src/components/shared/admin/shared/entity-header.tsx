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
    <div>
      <div className="flex items-center gap-2.5">
        <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
        <Badge variant="outline">{type}</Badge>
      </div>
      <p className="text-muted-foreground text-sm mt-1">
        /{slug} · {format(new Date(createdAt), "MMM d, yyyy")}
      </p>
    </div>
  );
}
