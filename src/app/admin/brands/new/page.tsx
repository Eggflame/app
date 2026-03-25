import { Heading } from "@/components/shared/admin/navigation/heading";
import { CreateBrandForm } from "@/features/brands/components/admin/create-brand-form";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreateBrandPage() {
  await requireAdmin();

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Add a Brand"
        description="Onboard a new brand organization."
      />
      <CreateBrandForm />
    </div>
  );
}
