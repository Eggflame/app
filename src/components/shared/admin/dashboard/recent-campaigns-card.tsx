import { formatDistanceToNow } from "date-fns";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

type Campaign = {
  id: string;
  name: string;
  status: string;
  createdAt: Date;
  brand: { organization: { name: string } };
};

interface RecentCampaignsCardProps {
  campaigns: Campaign[];
}

export function RecentCampaignsCard({ campaigns }: RecentCampaignsCardProps) {
  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between">
        <h3 className="text-base font-medium">Recent Campaigns</h3>
        <Link
          href="/admin/campaigns"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>
      <CardContent>
        {campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            No campaigns yet. Create your first campaign to get started.
          </p>
        ) : (
          <div className="-mx-3 max-h-[240px] overflow-y-auto">
            {campaigns.map((campaign) => (
              <Link
                key={campaign.id}
                href={`/admin/campaigns/${campaign.id}`}
                className="flex items-center justify-between rounded-lg px-3 py-3 transition-all hover:bg-muted/60 group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium text-muted-foreground group-hover:bg-foreground/10 transition-colors">
                    {campaign.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate group-hover:text-foreground transition-colors">
                      {campaign.name}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {campaign.brand.organization.name}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusBadge status={campaign.status} />
                  <span className="text-xs text-muted-foreground hidden sm:block w-16 text-right">
                    {formatDistanceToNow(campaign.createdAt, {
                      addSuffix: true,
                    })}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
