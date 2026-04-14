import { Heading } from "@/components/shared/navigation/heading";
import { AccountSettingsCard } from "@/features/auth/components/settings/account-settings-card";
import { ChangePasswordCard } from "@/features/auth/components/settings/change-password-card";
import { StripeSettingsCard } from "@/features/creators/components/settings/stripe-settings-card";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { requireCreator } from "@/lib/auth-helpers";

async function SettingsPage() {
  const { user, organization } = await requireCreator();

  const stripeAccountId = organization?.stripeAccountId;
  let isStripeVerified = false;
  if (stripeAccountId) {
    const status = await getStripeAccountStatus(stripeAccountId);
    isStripeVerified = status.isDetailsSubmitted;
  }

  return (
    <div className="space-y-6">
      <Heading
        title="Settings"
        description="Manage your account and payment settings."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <AccountSettingsCard user={{ name: user.name, email: user.email }} />
          <ChangePasswordCard />
        </div>
        <div>
          <StripeSettingsCard isVerified={isStripeVerified} />
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
