"use client";

import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";

interface Deliverable {
  id: string;
  title: string;
  status: string;
  dueDate: Date | string | null;
  amount: number | null;
  campaign: {
    id: string;
    name: string;
  };
}

interface UpcomingDeliverablesCardProps {
  deliverables: Deliverable[];
}

function formatAmount(amount: number) {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function statusVariant(status: string) {
  switch (status) {
    case "approved":
    case "paid":
      return "default" as const;
    case "submitted":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

export function UpcomingDeliverablesCard({
  deliverables,
}: UpcomingDeliverablesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming Deliverables</CardTitle>
      </CardHeader>
      <CardContent>
        {deliverables.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            message="No upcoming deliverables"
          />
        ) : (
          <div className="space-y-4">
            {deliverables.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-4"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate">
                      {d.title}
                    </span>
                    <Badge variant={statusVariant(d.status)}>
                      {d.status}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground truncate">
                    {d.campaign.name}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-0.5 shrink-0">
                  {d.dueDate && (
                    <span className="text-sm text-muted-foreground">
                      {format(new Date(d.dueDate), "MMM d")}
                    </span>
                  )}
                  {d.amount != null && (
                    <span className="text-xs text-muted-foreground">
                      {formatAmount(d.amount)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
