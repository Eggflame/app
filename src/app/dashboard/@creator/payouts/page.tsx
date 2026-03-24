import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";
import { stripe } from "@/lib/stripe";

async function PayoutsPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  const account = await stripe.accounts.retrieve(
    auth.organization.stripeAccountId!,
  );

  const payouts = await stripe.charges.list({
    stripeAccount: account.id,
  });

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
