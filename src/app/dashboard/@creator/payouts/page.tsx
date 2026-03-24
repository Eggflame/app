import { redirect } from "next/navigation";
import {
  getStripeAccount,
  getStripeAccountPayouts,
} from "@/features/creators/stripe";
import { requireAuth } from "@/lib/auth/helpers";

async function PayoutsPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  if (!auth.organization.stripeAccountId) {
    redirect("/onboarding");
  }

  const account = await getStripeAccount(auth.organization.stripeAccountId);
  const payouts = await getStripeAccountPayouts(account.id);

  return (
    <pre>
      {JSON.stringify(
        payouts.data.map((p) => {
          return `ID: ${p.id} | Amount: ${p.amount / 100} | Status: ${p.status}`;
        }),
        null,
        2,
      )}
      payouts
    </pre>
  );
}

export default PayoutsPage;
