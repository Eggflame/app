"use client";

import { format } from "date-fns";
import { CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface UpcomingDeliverable {
  id: string;
  title: string;
  dueDate: Date | null;
  campaign: { id: string; name: string } | null;
}

interface DeliverableOverviewCardProps {
  deliverables: UpcomingDeliverable[];
}

export function DeliverableOverviewCard({
  deliverables,
}: DeliverableOverviewCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming Deadlines</CardTitle>
      </CardHeader>
      <CardContent>
        {deliverables.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            message="No upcoming deadlines in the next 14 days"
          />
        ) : (
          <div className="space-y-3">
            {deliverables.map((deliverable) => (
              <div
                key={deliverable.id}
                className="flex items-center gap-4 rounded-lg border p-3"
              >
                <div className="text-muted-foreground shrink-0 text-sm">
                  {deliverable.dueDate
                    ? format(new Date(deliverable.dueDate), "MMM d")
                    : "No date"}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {deliverable.title}
                  </p>
                  {deliverable.campaign && (
                    <p className="text-muted-foreground truncate text-xs">
                      {deliverable.campaign.name}
                    </p>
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
