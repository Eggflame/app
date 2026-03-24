import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { getCreatorOnboardingState } from "@/features/creators/lib/get-creator-onboarding-state";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { requireAuth } from "@/lib/auth/helpers";

async function CreatorOnboardingPage() {
  const { user, organization } = await requireAuth();

  const stripeAccountStatus = await getStripeAccountStatus(
    organization?.stripeAccountId as string,
  );

  const { initialStep, initialData } = await getCreatorOnboardingState(
    user.id,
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
