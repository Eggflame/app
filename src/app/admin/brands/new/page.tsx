import type { Metadata } from "next";
import { BrandCreatePage } from "@/features/brands/components/admin/brand-create-page";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "New brand" };

export default async function NewBrandPage() {
  await requireAdmin();
  return <BrandCreatePage />;
}
