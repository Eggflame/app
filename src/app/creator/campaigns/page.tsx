// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { CampaignsIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { PageTitle } from "@/components/shared/page-title";
import { WorkTable } from "@/features/creator-app/components/work-table";
import { getCreatorWorkItems } from "@/features/creator-app/db";
import { toWorkRows } from "@/features/creator-app/work";
import { requireCreator } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function CreatorCampaignsPage() {
  const { creator } = await requireCreator();
  const [items, locale] = await Promise.all([
    getCreatorWorkItems(creator.id),
    getLocale(),
  ]);
  const rows = toWorkRows(items);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle>Campaigns</PageTitle>
      {rows.length > 0 ? (
        <WorkTable rows={rows} locale={locale} />
      ) : (
        <EmptyState
          variant="panel"
          icon={CampaignsIcon}
          message="Nothing booked yet"
          description="Campaigns you are booked on appear here."
        />
      )}
    </div>
  );
}
