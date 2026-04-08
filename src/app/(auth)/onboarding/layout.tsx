import { redirect } from "next/navigation";
import { hasPassword } from "@/features/auth/db";
import { requireAuth } from "@/lib/auth-helpers";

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

  const userHasPassword = await hasPassword(auth.user.id);
  if (!userHasPassword) {
    redirect("/set-password");
  }

  return auth.organization.type === "creator" ? creator : brand;
}

export default OnboardingLayout;
