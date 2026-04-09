import { requireAuth } from "@/lib/auth-helpers";

async function DashboardLayout({
  creator,
  brand,
}: {
  creator: React.ReactNode;
  brand: React.ReactNode;
}) {
  const auth = await requireAuth();
  return auth.organization.type === "creator" ? creator : brand;
}

export default DashboardLayout;
