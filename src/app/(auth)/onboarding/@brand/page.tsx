import { BrandOnboardingStepper } from "@/features/brands/components/onboarding/brand-onboarding-stepper";
import { getBrandOnboardingState } from "@/features/brands/db";
import type { Address } from "@/generated/prisma/client";
import { requireAuth } from "@/lib/auth-helpers";

async function BrandOnboardingPage() {
  const { user, organization } = await requireAuth();

  const { initialStep, initialData } = await getBrandOnboardingState(
    user.id,
    (organization?.billingAddress as Address | null) ?? null,
    (organization?.taxId as string) ?? null,
  );

  return (
    <BrandOnboardingStepper
      initialStep={initialStep}
      initialData={initialData}
    />
  );
}

export default BrandOnboardingPage;
