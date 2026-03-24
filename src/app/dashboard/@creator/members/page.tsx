import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";

async function MembersPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  return <>Members Page</>;
}

export default MembersPage;
