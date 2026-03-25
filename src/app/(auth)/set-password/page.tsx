import { redirect } from "next/navigation";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { hasPassword } from "@/features/auth/db";
import { requireAuth } from "@/lib/auth-helpers";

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
    <div className="w-full max-w-lg">
      <CreatePasswordForm />
    </div>
  );
}

export default SetPasswordPage;
