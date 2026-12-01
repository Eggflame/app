import { redirect } from "next/navigation";
import { homePathFor } from "@/features/auth/home-path";
import {
  getBrandByOrganizationId,
  getCreatorByOrganizationId,
} from "@/lib/actor-db";
import { requireAuth } from "@/lib/auth-helpers";

async function Homepage() {
  const { user, organization } = await requireAuth();
  if (user.role === "admin") redirect(homePathFor(user.role));

  const [brand, creator] = await Promise.all([
    getBrandByOrganizationId(organization.id),
    getCreatorByOrganizationId(organization.id),
  ]);
  const kind = brand ? "brand" : creator ? "creator" : null;
  redirect(homePathFor(user.role, kind));
}

export default Homepage;
