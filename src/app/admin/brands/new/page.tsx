import { Heading } from "@/components/admin/navigation/heading";
import { CreateOrganizationForm } from "@/features/organizations/components/admin/organizations/create-organization-form";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function CreateOrganizationPage() {
  await requireAdmin();

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Create Organization"
        description="Onboard a new Brand or Creator organization."
      />
      <CreateOrganizationForm />
    </div>
  );
}
