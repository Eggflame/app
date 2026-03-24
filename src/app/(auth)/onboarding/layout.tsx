import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/helpers";

async function OnboardingLayout({
  creator,
  brand,
}: {
  creator: React.ReactNode;
  brand: React.ReactNode;
}) {
  const auth = await requireAuth();

  if (!auth.organization) {
    redirect("/login");
  }

  if (auth.organization.onboardingComplete) {
    redirect("/dashboard");
  }

  return auth.organization.type === "creator" ? creator : brand;
}

export default OnboardingLayout;
