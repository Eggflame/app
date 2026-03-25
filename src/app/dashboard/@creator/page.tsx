import { requireCreator } from "@/lib/auth-helpers";

async function DashboardPage() {
  await requireCreator();

  return <>Creator Page</>;
}

export default DashboardPage;
