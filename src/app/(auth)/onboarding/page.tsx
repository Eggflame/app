import { redirect } from "next/navigation";
import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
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
    return (
      <CreatorOnboardingStepper
        userOnboardingComplete={!!auth.user.onboardingComplete}
      />
    );
  }

  return null;
}

export default OnboardingPage;
