import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";

async function DashboardLayout({
  creator,
  brand,
}: {
  creator: React.ReactNode;
  brand: React.ReactNode;
}) {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  const organizationType = auth.organization.type;
  return organizationType === "creator" ? creator : brand;
}

export default DashboardLayout;
