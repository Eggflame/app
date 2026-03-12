import { redirect } from "next/navigation";
import { hasPassword } from "@/features/auth/db";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { requireAuth } from "@/lib/auth/helpers";

async function SetPasswordPage() {
  const session = await requireAuth();

  if (
    !session.organization?.onboardingComplete ||
    session.user.role === "admin"
  ) {
    redirect("/onboarding");
  }

  if (await hasPassword(session.user.id)) {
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
