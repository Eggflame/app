import { format } from "date-fns";
import { Calendar } from "lucide-react";
import { BreadcrumbOverride } from "@/components/admin/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/admin/shared/status-badge";

interface EntityHeaderProps {
  id: string;
  name: string;
  slug: string;
  type: string;
  createdAt: Date | string;
}

export function EntityHeader({
  id,
  name,
  slug,
  type,
  createdAt,
}: EntityHeaderProps) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <BreadcrumbOverride segment={id} label={name} />
      <div className="flex items-start gap-4">
        <div className="bg-muted text-muted-foreground flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-sm font-semibold">
          {initials}
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
            <StatusBadge status={type} />
          </div>
          <div className="text-muted-foreground flex items-center gap-3 text-sm">
            <span>/{slug}</span>
            <span className="text-muted-foreground/40">·</span>
            <span className="flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              {format(new Date(createdAt), "MMM d, yyyy")}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
