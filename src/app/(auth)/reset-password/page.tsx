// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/features/auth/components/ui/reset-password-form";
import { isAuthenticated } from "@/lib/auth-helpers";

type Props = {
  searchParams: Promise<{ token?: string }>;
};

async function ResetPasswordPage({ searchParams }: Props) {
  const session = await isAuthenticated();

  if (session?.user && session.user.role === "admin") {
    redirect("/admin");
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
