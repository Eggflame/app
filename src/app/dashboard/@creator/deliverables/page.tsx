import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";

async function DeliverablesPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  return <>Deliverables Page</>;
}

export default DeliverablesPage;
