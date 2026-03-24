import { requireCreator } from "@/lib/auth/helpers";

async function MembersPage() {
  await requireCreator();

  return <>Members Page</>;
}

export default MembersPage;
