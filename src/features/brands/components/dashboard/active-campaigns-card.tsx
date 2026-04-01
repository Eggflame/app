"use client";

import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface CampaignWithStats {
  id: string;
  name: string;
  status: string;
  creator: { id: string; name: string; slug: string } | null;
  deliverableStats: { total: number; approved: number; pending: number };
}

interface ActiveCampaignsCardProps {
  campaigns: CampaignWithStats[];
}

function statusBadgeVariant(status: string) {
  switch (status) {
    case "active":
      return "success" as const;
    case "confirmed":
      return "info" as const;
    default:
      return "secondary" as const;
  }
}

export function ActiveCampaignsCard({ campaigns }: ActiveCampaignsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Active Campaigns</CardTitle>
      </CardHeader>
      <CardContent>
        {campaigns.length === 0 ? (
          <EmptyState icon={Megaphone} message="No active campaigns yet" />
        ) : (
          <div className="space-y-4">
            {campaigns.map((campaign) => {
              const progress =
                campaign.deliverableStats.total > 0
                  ? (campaign.deliverableStats.approved /
                      campaign.deliverableStats.total) *
                    100
                  : 0;

              return (
                <div
                  key={campaign.id}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{campaign.name}</p>
                      {campaign.creator && (
                        <p className="text-muted-foreground text-sm">
                          {campaign.creator.name}
                        </p>
                      )}
                    </div>
                    <Badge variant={statusBadgeVariant(campaign.status)}>
                      {campaign.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="bg-muted h-2 flex-1 rounded-full">
                      <div
                        className="bg-primary h-2 rounded-full transition-all"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <span className="text-muted-foreground whitespace-nowrap text-xs">
                      {campaign.deliverableStats.approved}/
                      {campaign.deliverableStats.total}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
