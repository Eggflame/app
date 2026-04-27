import type { LucideIcon } from "lucide-react";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";

export type AttentionItem = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  bgColor: string;
  iconColor: string;
};

interface NeedsAttentionCardProps {
  items: AttentionItem[];
}

export function NeedsAttentionCard({ items }: NeedsAttentionCardProps) {
  return (
    <SectionShell
      title="Needs attention"
      description="Items waiting on you to move things forward."
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-success/10 mb-3">
            <Check className="h-4 w-4 text-success" />
          </div>
          <p className="text-sm font-medium">All caught up</p>
          <p className="text-xs text-muted-foreground mt-1">
            Nothing requires your attention right now.
          </p>
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40 group"
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.bgColor}`}
                >
                  <item.icon className={`h-4 w-4 ${item.iconColor}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{item.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {item.description}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionShell>
  );
}
