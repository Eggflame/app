import { redirect } from "next/navigation";
import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { getCreatorOnboardingState } from "@/features/creators/lib/get-creator-onboarding-state";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { requireAuth } from "@/lib/auth/helpers";

async function OnboardingPage() {
  const auth = await requireAuth();
  if (!auth.user || !auth.session || !auth.organization) {
    redirect("/login");
  }

  if (auth.organization.onboardingComplete) {
    redirect("/dashboard");
  }

  // TODO: Add brand onboarding stepper
  if (auth.organization.type === "creator") {
    const stripeAccountStatus = await getStripeAccountStatus(
      auth.organization.stripeAccountId!,
    );

    const { initialStep, initialData } = await getCreatorOnboardingState(
      auth.user.id,
      auth.organization.id,
      auth.organization.metadata,
      stripeAccountStatus.isDetailsSubmitted,
    );

    return (
      <CreatorOnboardingStepper
        initialStep={initialStep}
        initialData={initialData}
      />
    );
  }

  return null;
}

export default OnboardingPage;
