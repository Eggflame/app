import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";

async function CampaignsPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  return <>Campaigns Page</>;
}

export default CampaignsPage;
