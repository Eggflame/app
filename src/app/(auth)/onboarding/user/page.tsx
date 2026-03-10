import { redirect } from "next/navigation";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { requireAuth, requireOrgOnboarded } from "@/lib/auth/helpers";

async function SetPasswordPage() {
  const session = await requireAuth();

  if (session.user.onboardingComplete) {
    await requireOrgOnboarded();
    redirect("/dashboard");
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
