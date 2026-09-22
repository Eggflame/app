import { PayoutSetupCard } from "@/features/creator-app/components/payout-setup-card";
import { WorkSection } from "@/features/creator-app/components/work-section";
import { greetingFor } from "@/features/creator-app/greeting";
import { loadPayoutSetupState } from "@/features/creator-app/payout-setup";
import { requireCreator } from "@/lib/auth-helpers";

export default async function CreatorHomePage() {
  const { user, creator } = await requireCreator();
  const payoutSetup = await loadPayoutSetupState(creator);
  const isVerified = payoutSetup === "verified";

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-[22px] font-semibold tracking-tight">
        {greetingFor(user.name)}
      </h1>
      {!isVerified && <PayoutSetupCard state={payoutSetup} />}
      <WorkSection isVerified={isVerified} />
    </div>
  );
}
