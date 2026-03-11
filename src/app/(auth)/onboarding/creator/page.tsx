import { CreatorOnboardingStepper } from "@/features/creators/components/onboarding/creator-onboarding-stepper";
import { OnboardingNavbar } from "@/features/creators/components/onboarding/onboarding-navbar";

async function CreatorSetupPage() {
  return (
    <div className="w-full">
      <OnboardingNavbar />
      <div className="px-4">
        <CreatorOnboardingStepper />
      </div>
    </div>
  );
}

export default CreatorSetupPage;
