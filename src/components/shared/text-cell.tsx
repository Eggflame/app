import { Placeholder } from "@/components/shared/placeholder";
import { cn } from "@/lib/utils";

interface TextCellProps {
  children: string | null | undefined;
  tone?: "default" | "muted";
  className?: string;
}

export function TextCell({
  children,
  tone = "muted",
  className,
}: TextCellProps) {
  if (!children) return <Placeholder tone="muted" className={className} />;
  return (
    <div
      className={cn(
        "truncate",
        tone === "muted" && "text-muted-foreground",
        className,
      )}
      title={children}
    >
      {children}
    </div>
  );
}
