import { Heading } from "@/components/shared/navigation/heading";
import { OrganizationsDataTable as DataTable } from "@/features/organizations/components/admin/data-table";
import { ExportBrandsCsvButton } from "@/features/organizations/components/admin/export-brands-csv-button";
import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("brand");

  return (
    <div className="space-y-4">
      <Heading
        title="Brands"
        description="Manage your brands and users."
        action={<ExportBrandsCsvButton />}
      />
      <DataTable
        data={organizations || []}
        basePath="/admin/brands"
        organizationType="brand"
      />
    </div>
  );
}
