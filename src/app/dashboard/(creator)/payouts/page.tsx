import { Heading } from "@/components/shared/navigation/heading";
import { enrichPayouts, getPayoutsByCreatorId } from "@/features/payouts/db";
import { PayoutTable } from "@/features/payouts/components/dashboard/data-table";
import { requireCreator } from "@/lib/auth-helpers";

export default async function PayoutsPage() {
  const auth = await requireCreator();

  const payouts = await getPayoutsByCreatorId(auth.organization?.id ?? "");
  const enriched = await enrichPayouts(payouts);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Payouts"
        description="Track payments for your campaign work."
      />
      <PayoutTable data={enriched} />
    </div>
  );
}
