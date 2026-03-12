import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/components/ui/login-form";
import { requireAuth } from "@/lib/auth/helpers";

async function LoginPage() {
  const auth = await requireAuth();

  if (auth.session && auth.organization?.onboardingComplete) {
    redirect("/dashboard");
  }

  if (auth.session && !auth.organization?.onboardingComplete) {
    redirect("/onboarding");
  }

  return (
    <div className="w-full max-w-md">
      <LoginForm />
    </div>
  );
}

export default LoginPage;
