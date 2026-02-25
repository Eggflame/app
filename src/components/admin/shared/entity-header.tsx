import { format } from "date-fns";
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
  return (
    <>
      <BreadcrumbOverride segment={id} label={name} />
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
          <StatusBadge status={type} />
        </div>
        <p className="text-muted-foreground text-sm mt-1">
          /{slug} · {format(new Date(createdAt), "MMM d, yyyy")}
        </p>
      </div>
    </>
  );
}
