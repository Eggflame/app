import { formatDistanceToNowStrict } from "date-fns";
import { ArrowRight, Megaphone } from "lucide-react";
import Link from "next/link";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import type { getRecentCampaigns } from "@/features/campaigns/db";

type RecentCampaign = Awaited<ReturnType<typeof getRecentCampaigns>>[number];

export function ActiveCampaignsCard({
  campaigns,
}: {
  campaigns: RecentCampaign[];
}) {
  return (
    <DashboardSection
      className="flex flex-1 flex-col"
      title="Active campaigns"
      action={
        <Link
          href="/admin/campaigns"
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        >
          View all
          <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {campaigns.length === 0 ? (
        <EmptyState
          variant="panel"
          icon={Megaphone}
          message="No active campaigns."
        />
      ) : (
        <ul className="divide-y rounded-lg border">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <Link
                href={`/admin/campaigns/${campaign.id}`}
                className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium leading-tight">
                    {campaign.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {campaign.brand.organization.name}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <StatusBadge status={campaign.status} />
                  <span className="hidden whitespace-nowrap text-right text-xs text-muted-foreground tabular-nums sm:block">
                    {formatDistanceToNowStrict(campaign.createdAt, {
                      addSuffix: true,
                    })}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashboardSection>
  );
}
