import { formatDistanceToNow } from "date-fns";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";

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
    <SectionShell
      title="Recent campaigns"
      description="The latest campaigns across all brands."
      action={
        <Link
          href="/admin/campaigns"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {campaigns.length === 0 ? (
        <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
          No campaigns yet.
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <Link
                href={`/admin/campaigns/${campaign.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/40 group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium text-muted-foreground">
                    {campaign.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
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
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionShell>
  );
}
