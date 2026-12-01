import { redirect } from "next/navigation";
import { CreatePasswordForm } from "@/features/auth/components/ui/create-password-form";
import { getOrganizationKindForUser } from "@/features/auth/db";
import { homePathFor } from "@/features/auth/home-path";
import { hasPassword } from "@/lib/actor-db";
import { isAuthenticated } from "@/lib/auth-helpers";

async function SetPasswordPage() {
  const session = await isAuthenticated();
  if (!session?.user) redirect("/login");

  const organizationKind =
    session.user.role === "admin"
      ? null
      : await getOrganizationKindForUser(
          session.user.id,
          session.session.activeOrganizationId,
        );
  const homePath = homePathFor(session.user.role, organizationKind);
  if (await hasPassword(session.user.id)) redirect(homePath);

  return <CreatePasswordForm email={session.user.email} homePath={homePath} />;
}

export default SetPasswordPage;
