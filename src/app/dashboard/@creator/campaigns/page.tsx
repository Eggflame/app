import { requireCreator } from "@/lib/auth-helpers";

async function CampaignsPage() {
  await requireCreator();

  return <>Campaigns Page</>;
}

export default CampaignsPage;
