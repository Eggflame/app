import { redirect } from "next/navigation";
import { BrandOnboardingStepper } from "@/features/brands/components/onboarding/brand-onboarding-stepper";
import { getBrandOnboardingState } from "@/features/brands/lib/get-brand-onboarding-state";
import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { getCreatorOnboardingState } from "@/features/creators/lib/get-creator-onboarding-state";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import type { Address } from "@/generated/prisma/client";
import { requireAuth } from "@/lib/auth/helpers";

async function OnboardingPage() {
  const auth = await requireAuth();
  if (!auth.user || !auth.session || !auth.organization) {
    redirect("/login");
  }

  if (auth.organization.onboardingComplete) {
    redirect("/dashboard");
  }

  if (auth.organization.type === "brand") {
    const { initialStep, initialData } = await getBrandOnboardingState(
      auth.user.id,
      (auth.organization.billingAddress as Address | null) ?? null,
      (auth.organization.taxId as string) ?? null,
    );

    return (
      <BrandOnboardingStepper
        initialStep={initialStep}
        initialData={initialData}
      />
    );
  }

  if (auth.organization.type === "creator") {
    const stripeAccountStatus = await getStripeAccountStatus(
      auth.organization.stripeAccountId as string,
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
