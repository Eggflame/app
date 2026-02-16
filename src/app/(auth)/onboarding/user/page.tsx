import { CreatePasswordForm } from "@/components/auth/create-password-form";
import { getActiveOrganization, isAuthenticated } from "@/lib/auth/helpers";
import { redirect } from "next/navigation";

async function SetPasswordPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  const { user } = result;

  const organization = await getActiveOrganization();

  if (user.onboardingComplete && organization?.onboardingComplete) {
    redirect("/dashboard");
  }

  if (user.onboardingComplete && !organization?.onboardingComplete) {
    redirect("/onboarding/organization");
  }

  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="w-full max-w-sm">
        <CreatePasswordForm />
      </div>
    </div>
  );
}

export default SetPasswordPage;
