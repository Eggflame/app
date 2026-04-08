import { redirect } from "next/navigation";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { hasPassword } from "@/features/auth/db";
import { requireAuth } from "@/lib/auth-helpers";

async function SetPasswordPage() {
  const session = await requireAuth();

  if (session.user.role === "admin") {
    redirect("/admin");
  }

  if (await hasPassword(session.user.id)) {
    if (session.organization?.onboardingComplete) {
      redirect("/dashboard");
    }
    redirect("/onboarding");
  }

  return (
    <div className="w-full max-w-lg">
      <CreatePasswordForm />
    </div>
  );
}

export default SetPasswordPage;
