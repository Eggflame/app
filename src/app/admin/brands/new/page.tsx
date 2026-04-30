import { BrandCreatePage } from "@/features/brands/components/admin/brand-create-page";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function NewBrandPage() {
  await requireAdmin();
  return <BrandCreatePage />;
}
