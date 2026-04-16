import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: number | string;
  icon: LucideIcon;
  description?: string;
  href?: string;
  trend?: {
    value: number;
    label: string;
  };
}

export function StatCard({
  title,
  value,
  icon: Icon,
  description,
  href,
  trend,
}: StatCardProps) {
  const content = (
    <Card
      className={cn(
        "relative overflow-hidden transition-all duration-150",
        href && "hover:bg-muted/50 hover:border-border/80 group/stat",
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
        <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-muted transition-colors duration-150 group-hover/stat:bg-foreground/10">
          {href ? (
            <ArrowUpRight className="h-4 w-4 text-foreground opacity-0 group-hover/stat:opacity-100 transition-opacity duration-150 absolute" />
          ) : null}
          <Icon
            className={cn(
              "h-4 w-4 text-muted-foreground transition-opacity duration-150",
              href && "group-hover/stat:opacity-0",
            )}
          />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight font-mono">
          {typeof value === "number" ? value.toLocaleString() : value}
        </div>
        {trend && (
          <p
            className={`text-xs mt-1.5 flex items-center gap-1 ${trend.value >= 0 ? "text-success" : "text-destructive"}`}
          >
            {trend.value >= 0 ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            <span className="font-medium">
              {trend.value >= 0 ? "+" : ""}
              {trend.value}%
            </span>
            <span className="text-muted-foreground">{trend.label}</span>
          </p>
        )}
        {!trend && description && (
          <p className="text-xs text-muted-foreground mt-1.5">{description}</p>
        )}
      </CardContent>
    </Card>
  );

  if (href) {
    return <Link href={href}>{content}</Link>;
  }

  return content;
}
