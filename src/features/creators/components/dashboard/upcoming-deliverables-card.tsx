"use client";

import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Deliverable {
  id: string;
  title: string;
  status: string;
  dueDate: Date | string | null;
  campaign: {
    id: string;
    name: string;
  };
}

interface UpcomingDeliverablesCardProps {
  deliverables: Deliverable[];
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
          <EmptyState icon={CalendarDays} message="No upcoming deliverables" />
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
                    <StatusBadge status={d.status} />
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
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
