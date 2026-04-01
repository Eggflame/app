"use client";

import { Megaphone } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";

interface Campaign {
  id: string;
  name: string;
  brief: string | null;
  brand?: {
    id: string;
    name: string;
  } | null;
  deliverables?: { id: string }[];
}

interface ActiveCampaignsCardProps {
  campaigns: Campaign[];
}

export function ActiveCampaignsCard({
  campaigns,
}: ActiveCampaignsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Active Campaigns</CardTitle>
      </CardHeader>
      <CardContent>
        {campaigns.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            message="No active campaigns assigned to you"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {campaigns.map((campaign) => (
              <Card key={campaign.id} size="sm">
                <CardHeader>
                  <CardTitle>{campaign.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1">
                    {campaign.brand && (
                      <p className="text-xs text-muted-foreground">
                        {campaign.brand.name}
                      </p>
                    )}
                    {campaign.brief && (
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {campaign.brief.length > 100
                          ? `${campaign.brief.slice(0, 100)}...`
                          : campaign.brief}
                      </p>
                    )}
                    {campaign.deliverables && (
                      <p className="text-xs text-muted-foreground">
                        {campaign.deliverables.length}{" "}
                        {campaign.deliverables.length === 1
                          ? "deliverable"
                          : "deliverables"}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
