import { Heading } from "@/components/shared/navigation/heading";
import { OrganizationsDataTable as DataTable } from "@/features/organizations/components/admin/data-table";
import { ExportCreatorsCsvButton } from "@/features/organizations/components/admin/export-creators-csv-button";
import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("creator");

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Creators"
        description="Manage your creators and users."
        action={<ExportCreatorsCsvButton />}
      />
      <DataTable
        data={organizations || []}
        basePath="/admin/creators"
        organizationType="creator"
      />
    </div>
  );
}
