import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { CampaignLifecycleMock } from "@/features/campaigns/components/admin/campaign-lifecycle-mock";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignLifecycleMockPage() {
  await requireAdmin();

  return (
    <>
      <BreadcrumbOverride segment="mock" label="Lifecycle mock" />
      <CampaignLifecycleMock />
    </>
  );
}
