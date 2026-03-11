import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { OnboardingNavbar } from "@/features/creators/components/onboarding/onboarding-navbar";

async function OnboardingPage() {
  // TODO: Check if organization is onboarded
  // TODO: Check organization type
  return (
    <div className="w-full">
      <OnboardingNavbar />
      <div className="px-4">
        <CreatorOnboardingStepper />
      </div>
    </div>
  );
}

export default OnboardingPage;
