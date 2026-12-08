// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { PageTitle } from "@/components/shared/page-title";
import { PayoutSetupCard } from "@/features/creator-app/components/payout-setup-card";
import { WorkSection } from "@/features/creator-app/components/work-section";
import { WorkStats } from "@/features/creator-app/components/work-stats";
import {
  getCreatorWorkItems,
  getReleasedPayouts,
} from "@/features/creator-app/db";
import { greetingFor } from "@/features/creator-app/greeting";
import { loadPayoutSetupState } from "@/features/creator-app/payout-setup";
import {
  summarizeWork,
  toPayoutRows,
  toWorkRows,
} from "@/features/creator-app/work";
import { requireCreator } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function CreatorHomePage() {
  const { user, creator } = await requireCreator();
  const [payoutSetup, workItems, payouts, locale] = await Promise.all([
    loadPayoutSetupState(creator),
    getCreatorWorkItems(creator.id),
    getReleasedPayouts(creator.id),
    getLocale(),
  ]);
  const isVerified = payoutSetup === "verified";
  const workRows = toWorkRows(workItems);
  const payoutRows = toPayoutRows(payouts);
  const hasWork = workRows.length > 0 || payoutRows.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <PageTitle>{greetingFor(user.name)}</PageTitle>
      {!isVerified && <PayoutSetupCard state={payoutSetup} />}
      {hasWork && (
        <WorkStats
          summary={summarizeWork(workRows, payoutRows, new Date())}
          currency={creator.currency}
          locale={locale}
        />
      )}
      <WorkSection isVerified={isVerified} rows={workRows} locale={locale} />
    </div>
  );
}
