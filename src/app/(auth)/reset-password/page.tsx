import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/features/auth/components/ui/reset-password-form";
import { isAuthenticated } from "@/lib/auth-helpers";

type Props = {
  searchParams: Promise<{ token?: string }>;
};

async function ResetPasswordPage({ searchParams }: Props) {
  const session = await isAuthenticated();

  if (session?.user) {
    redirect("/dashboard");
  }

  const { token } = await searchParams;

  if (!token) {
    redirect("/forgot-password");
  }

  return (
    <div className="w-full max-w-lg">
      <ResetPasswordForm token={token} />
    </div>
  );
}

export default ResetPasswordPage;
