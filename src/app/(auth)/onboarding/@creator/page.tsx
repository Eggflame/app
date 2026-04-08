import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { getCreatorOnboardingState } from "@/features/creators/db";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { requireAuth } from "@/lib/auth-helpers";

async function CreatorOnboardingPage() {
  const { organization } = await requireAuth();

  const stripeAccountStatus = await getStripeAccountStatus(
    organization?.stripeAccountId as string,
  );

  const { initialStep, initialData } = await getCreatorOnboardingState(
    organization?.id as string,
    organization?.metadata,
    stripeAccountStatus.isDetailsSubmitted,
  );

  return (
    <CreatorOnboardingStepper
      initialStep={initialStep}
      initialData={initialData}
    />
  );
}

export default CreatorOnboardingPage;
