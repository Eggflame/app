import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreateOrgProfileForm } from "@/features/auth/components/ui/create-org-profile-form";
import { auth } from "@/lib/auth";
import {
  getActiveOrganization,
  requireUserOnboarded,
} from "@/lib/auth/helpers";
import { logger } from "@/lib/logger";

async function OrganizationSetupPage() {
  await requireUserOnboarded();

  const organization = await getActiveOrganization();

  if (!organization) {
    logger.warn("User has no active organization. Logging out.");
    await auth.api.signOut({ headers: await headers() });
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
