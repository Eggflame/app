import { formatDistanceToNowStrict } from "date-fns";
import Link from "next/link";
import { CampaignsIcon, NextIcon } from "@/components/icons";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import type { getRecentCampaigns } from "@/features/campaigns/db";
import { cn } from "@/lib/utils";

type RecentCampaign = Awaited<ReturnType<typeof getRecentCampaigns>>[number];

export function OpenCampaignsCard({
  campaigns,
  className,
}: {
  campaigns: RecentCampaign[];
  className?: string;
}) {
  return (
    <DashboardSection
      className={cn("flex flex-1 flex-col", className)}
      title="Open campaigns"
      action={
        <Link
          href="/admin/campaigns"
          className="inline-flex items-center gap-1 text-small text-muted-foreground transition-colors hover:text-foreground"
        >
          View all
          <NextIcon className="size-3.5" />
        </Link>
      }
    >
      {campaigns.length === 0 ? (
        <EmptyState
          variant="panel"
          icon={CampaignsIcon}
          message="No open campaigns."
          className="flex-1"
        />
      ) : (
        <ul className="flex-1 divide-y rounded-lg border">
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
                  <StatusBadge status={campaign.status} kind="campaign" />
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
