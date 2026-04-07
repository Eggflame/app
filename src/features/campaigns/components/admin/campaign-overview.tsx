import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  Campaign,
  Channel,
  Organization,
} from "@/generated/prisma/client";

interface Deliverable {
  id: string;
  status: string;
  creator: Organization | null;
  channel: Channel | null;
}

interface CampaignOverviewProps {
  campaign: Campaign & {
    brand: Organization | null;
    creator: Organization | null;
    deliverables: Deliverable[];
  };
}

export function CampaignOverview({ campaign }: CampaignOverviewProps) {
  const totalDeliverables = campaign.deliverables.length;
  const approvedCount = campaign.deliverables.filter(
    (d) => d.status === "approved" || d.status === "published",
  ).length;
  const pendingCount = campaign.deliverables.filter(
    (d) =>
      d.status === "pending" ||
      d.status === "draft" ||
      d.status === "submitted" ||
      d.status === "revision",
  ).length;

  const statusVariant =
    campaign.status === "active"
      ? "success"
      : campaign.status === "completed"
        ? "secondary"
        : "outline";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Campaign Details</CardTitle>
          <CardDescription>Overview of this campaign</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-x-8 gap-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Brand</p>
              <p className="font-medium">{campaign.brand?.name || "—"}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Creator</p>
              <p className="font-medium">{campaign.creator?.name || "—"}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Start Date</p>
              <p className="font-medium">
                {campaign.startDate
                  ? format(new Date(campaign.startDate), "MMM d, yyyy")
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">End Date</p>
              <p className="font-medium">
                {campaign.endDate
                  ? format(new Date(campaign.endDate), "MMM d, yyyy")
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Budget</p>
              <p className="font-medium">
                {campaign.budget != null
                  ? `€${campaign.budget.toLocaleString()}`
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Status</p>
              <Badge variant={statusVariant} className="capitalize mt-0.5">
                {campaign.status}
              </Badge>
            </div>
          </div>

          {campaign.brief && (
            <div className="mt-6 border-t pt-4">
              <p className="text-sm text-muted-foreground mb-1">Brief</p>
              <p className="text-sm whitespace-pre-wrap">{campaign.brief}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-3 gap-4">
        <Card size="sm" className="border-t-2 border-t-primary/60">
          <CardContent className="pt-4 pb-4">
            <p className="text-sm text-muted-foreground">Total Deliverables</p>
            <p className="text-2xl font-bold tracking-tight">
              {totalDeliverables}
            </p>
          </CardContent>
        </Card>
        <Card size="sm" className="border-t-2 border-t-primary/60">
          <CardContent className="pt-4 pb-4">
            <p className="text-sm text-muted-foreground">Pending</p>
            <p className="text-2xl font-bold tracking-tight">{pendingCount}</p>
          </CardContent>
        </Card>
        <Card size="sm" className="border-t-2 border-t-primary/60">
          <CardContent className="pt-4 pb-4">
            <p className="text-sm text-muted-foreground">Approved</p>
            <p className="text-2xl font-bold tracking-tight">{approvedCount}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
