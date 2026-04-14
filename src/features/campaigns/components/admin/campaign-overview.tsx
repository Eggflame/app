import { FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Campaign, Organization } from "@/generated/prisma/client";

interface CampaignOverviewProps {
  campaign: Campaign & {
    brand: Organization | null;
  };
}

export function CampaignOverview({ campaign }: CampaignOverviewProps) {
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
                Status
              </dt>
              <dd className="mt-1">
                <StatusBadge status={campaign.status} />
              </dd>
            </div>
            {campaign.referenceId && (
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Reference ID
                </dt>
                <dd className="mt-1 text-sm font-medium font-mono">
                  {campaign.referenceId}
                </dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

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
