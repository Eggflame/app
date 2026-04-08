import { format } from "date-fns";
import { Calendar, FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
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
  amount: number | null;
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
  const totalSpent = campaign.deliverables.reduce(
    (sum, d) => sum + (d.amount ?? 0),
    0,
  );
  const budgetPercentage =
    campaign.budget && campaign.budget > 0
      ? Math.min(100, Math.round((totalSpent / campaign.budget) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Campaign Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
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
              <dd className="mt-1">
                <span className="text-sm font-medium font-mono">
                  {campaign.budget != null
                    ? `€${campaign.budget.toLocaleString()}`
                    : "—"}
                </span>
                {campaign.budget != null && campaign.budget > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${budgetPercentage}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      €{totalSpent.toLocaleString()} spent ({budgetPercentage}%)
                    </p>
                  </div>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {campaign.startDate && campaign.endDate && (
        <div className="flex items-center gap-3 px-1 text-sm text-muted-foreground">
          <Calendar className="h-4 w-4 shrink-0" />
          <span className="font-medium text-foreground">
            {format(new Date(campaign.startDate), "MMM d, yyyy")}
          </span>
          <div className="h-px flex-1 bg-border" />
          <span className="font-medium text-foreground">
            {format(new Date(campaign.endDate), "MMM d, yyyy")}
          </span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Brief</CardTitle>
        </CardHeader>
        <CardContent>
          {campaign.brief ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap">
              {campaign.brief}
            </p>
          ) : (
            <EmptyState
              icon={FileText}
              message="No brief added yet"
              description="Add a brief in the Edit tab to describe this campaign."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
