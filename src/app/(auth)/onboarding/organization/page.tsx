import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreateOrgProfileForm } from "@/components/auth/create-org-profile-form";
import { auth } from "@/lib/auth";
import { getActiveOrganization, isAuthenticated } from "@/lib/auth/helpers";
import { logger } from "@/lib/logger";

async function OrganizationSetupPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  const { user } = result;

  if (!user.onboardingComplete) {
    redirect("/onboarding/user");
  }

  const organization = await getActiveOrganization();

  if (!organization) {
    logger.warn(
      `User ${user.id} does not have an active organization. Logging out.`,
    );

    await auth.api.signOut({
      headers: await headers(),
    });

    redirect("/login");
  }

  if (organization.onboardingComplete) {
    redirect("/dashboard");
  }

  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="w-full max-w-sm">
        <CreateOrgProfileForm
          organization={{
            ...organization,
            type: organization.type as "brand" | "creator",
          }}
        />
      </div>
    </div>
  );
}

export default OrganizationSetupPage;
