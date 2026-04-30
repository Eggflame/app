import { CreatorCreatePage } from "@/features/creators/components/admin/creator-create-page";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function NewCreatorPage() {
  await requireAdmin();
  return <CreatorCreatePage />;
}
