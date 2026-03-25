import { requireCreator } from "@/lib/auth-helpers";

async function DeliverablesPage() {
  await requireCreator();

  return <>Deliverables Page</>;
}

export default DeliverablesPage;
