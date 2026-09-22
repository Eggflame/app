import { OnboardingWizard } from "@/features/creator-app/components/onboarding-wizard";
import { creatorHasChannels } from "@/features/creator-app/db";
import { STRIPE_CONNECT_COUNTRY_CODES } from "@/features/creators/stripe-supported-countries";
import { requireCreator } from "@/lib/auth-helpers";

export default async function CreatorOnboardingPage() {
  const { user, organization, creator } = await requireCreator();
  const isComplete = await creatorHasChannels(creator.id);
  const withoutEmail = (value: string) => (value === user.email ? "" : value);

  return (
    <OnboardingWizard
      isComplete={isComplete}
      defaultValues={{
        creatorName: withoutEmail(organization.name),
        yourName: withoutEmail(user.name),
        country: STRIPE_CONNECT_COUNTRY_CODES.find(
          (code) => code === creator.taxCountry,
        ),
      }}
    />
  );
}
