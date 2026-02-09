import { getActiveOrganization, isAuthenticated } from "@/lib/auth/helpers";
import { redirect } from "next/navigation";

async function DashboardPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (!result?.user.onboardingComplete) {
    redirect("/onboarding/user");
  }

  const organization = await getActiveOrganization();

  if (!organization?.onboardingComplete) {
    redirect("/onboarding/organization");
  }
  return <div>DashboardPage</div>;
}

export default DashboardPage;
