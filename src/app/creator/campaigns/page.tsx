import { EmptyRows } from "@/features/creator-app/components/empty-rows";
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
      <h1 className="text-[22px] font-semibold tracking-tight">Campaigns</h1>
      {rows.length > 0 ? (
        <WorkTable rows={rows} locale={locale} />
      ) : (
        <EmptyRows
          title="Nothing booked yet"
          hint="Campaigns you are booked on appear here."
        />
      )}
    </div>
  );
}
