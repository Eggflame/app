import Link from "next/link";
import { CampaignsIcon, NextIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { WorkTable } from "@/features/creator-app/components/work-table";
import type { WorkRow } from "@/features/creator-app/work";

const HOME_ROW_LIMIT = 5;

export function WorkSection({
  isVerified,
  rows,
  locale,
}: {
  isVerified: boolean;
  rows: WorkRow[];
  locale: string;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-base font-semibold">Your work</h2>
        {rows.length > HOME_ROW_LIMIT && (
          <Link
            href="/creator/campaigns"
            className="inline-flex min-h-9 -my-2 items-center gap-1 py-2 text-xs text-muted-foreground hover:text-foreground md:my-0 md:min-h-0 md:py-0"
          >
            All campaigns
            <NextIcon className="size-3" />
          </Link>
        )}
      </div>
      {rows.length > 0 ? (
        <WorkTable rows={rows.slice(0, HOME_ROW_LIMIT)} locale={locale} />
      ) : (
        <EmptyState
          variant="panel"
          icon={CampaignsIcon}
          message="Nothing booked yet"
          description={
            isVerified
              ? "Campaigns you are booked on appear here."
              : "Campaigns appear here once your Stripe account is verified."
          }
        />
      )}
    </section>
  );
}
