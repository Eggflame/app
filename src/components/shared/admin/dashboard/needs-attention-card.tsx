import type { LucideIcon } from "lucide-react";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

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
    <Card className="h-full">
      <CardHeader>
        <h3 className="text-base font-medium">Needs Attention</h3>
      </CardHeader>
      <CardContent className="flex-1">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/10 mb-3">
              <Check className="h-5 w-5 text-success" />
            </div>
            <p className="text-sm font-medium">All caught up</p>
            <p className="text-xs text-muted-foreground mt-1">
              Nothing requires your attention right now.
            </p>
          </div>
        ) : (
          <div className="-mx-3 max-h-[240px] overflow-y-auto">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 rounded-lg px-3 py-3 transition-all hover:bg-muted/60 group"
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-all ${item.bgColor} group-hover:scale-105`}
                >
                  <item.icon className={`h-4 w-4 ${item.iconColor}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium group-hover:text-foreground transition-colors">
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.description}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
