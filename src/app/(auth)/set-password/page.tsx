import { redirect } from "next/navigation";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { hasPassword } from "@/features/auth/db";
import { homePathFor } from "@/features/auth/home-path";
import { isAuthenticated } from "@/lib/auth-helpers";

async function SetPasswordPage() {
  const session = await isAuthenticated();
  if (!session?.user) redirect("/login");

  const homePath = homePathFor(session.user.role);
  if (await hasPassword(session.user.id)) redirect(homePath);

  return <CreatePasswordForm email={session.user.email} homePath={homePath} />;
}

export default SetPasswordPage;
