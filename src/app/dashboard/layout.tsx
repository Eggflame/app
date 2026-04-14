import { requireAuth } from "@/lib/auth-helpers";

async function DashboardLayout({
  creator,
}: {
  creator: React.ReactNode;
}) {
  await requireAuth();
  return creator;
}

export default DashboardLayout;
