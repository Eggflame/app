import { redirect } from "next/navigation";
import { getCreatorByOrganizationId } from "@/features/creators/db";
import { requireAuth } from "@/lib/auth-helpers";

async function Homepage() {
  const { user, organization } = await requireAuth();
  if (user.role === "admin") redirect("/admin");

  const creator = await getCreatorByOrganizationId(organization.id);
  redirect(creator ? "/creator" : "/login");
}

export default Homepage;
