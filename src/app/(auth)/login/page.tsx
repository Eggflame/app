import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/components/ui/login-form";
import { getActiveOrganization, isAuthenticated } from "@/lib/auth-helpers";

async function LoginPage() {
  const session = await isAuthenticated();

  if (session?.user) {
    const organization = await getActiveOrganization();

    if (organization?.onboardingComplete) {
      redirect("/dashboard");
    }

    redirect("/onboarding");
  }

  return (
    <div className="w-full max-w-md">
      <LoginForm />
    </div>
  );
}

export default LoginPage;
