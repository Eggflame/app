import { Heading } from "@/components/shared/admin/navigation/heading";
import { CreateCreatorForm } from "@/features/creators/components/admin/create-creator-form";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreateCreatorPage() {
  await requireAdmin();

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Add a Creator"
        description="Onboard a new creator organization."
      />
      <CreateCreatorForm />
    </div>
  );
}
