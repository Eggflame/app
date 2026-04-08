import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/components/ui/login-form";
import { isAuthenticated } from "@/lib/auth-helpers";

async function LoginPage() {
  const session = await isAuthenticated();

  if (session?.user) {
    redirect("/dashboard");
  }

  return (
    <div className="w-full max-w-md">
      <LoginForm />
    </div>
  );
}

export default LoginPage;
