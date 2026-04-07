import { format } from "date-fns";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-5">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Brand
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {campaign.brand?.name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Creator
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {campaign.creator?.name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Status
              </dt>
              <dd className="mt-1">
                <StatusBadge status={campaign.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Start Date
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {campaign.startDate
                  ? format(new Date(campaign.startDate), "MMM d, yyyy")
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                End Date
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {campaign.endDate
                  ? format(new Date(campaign.endDate), "MMM d, yyyy")
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Budget
              </dt>
              <dd className="mt-1 text-sm font-medium font-mono">
                {campaign.budget != null
                  ? `€${campaign.budget.toLocaleString()}`
                  : "—"}
              </dd>
            </div>
          </dl>

          {campaign.brief && (
            <div className="mt-6 pt-5 border-t border-border/60">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Brief
              </dt>
              <dd className="mt-2 text-sm leading-relaxed whitespace-pre-wrap">
                {campaign.brief}
              </dd>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-3 gap-4">
        <Card size="sm">
          <CardContent className="pt-4 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total
            </p>
            <p className="text-2xl font-semibold tracking-tight font-mono mt-1">
              {totalDeliverables}
            </p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="pt-4 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              In Progress
            </p>
            <p className="text-2xl font-semibold tracking-tight font-mono mt-1">
              {pendingCount}
            </p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="pt-4 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Approved
            </p>
            <p className="text-2xl font-semibold tracking-tight font-mono mt-1">
              {approvedCount}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
