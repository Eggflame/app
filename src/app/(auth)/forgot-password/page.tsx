import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/features/auth/components/ui/forgot-password-form";
import { isAuthenticated } from "@/lib/auth-helpers";

async function ForgotPasswordPage() {
  const session = await isAuthenticated();

  if (session?.user) {
    redirect("/dashboard");
  }

  return (
    <div className="w-full max-w-md">
      <ForgotPasswordForm />
    </div>
  );
}

export default ForgotPasswordPage;
