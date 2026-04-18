import { Heading } from "@/components/shared/navigation/heading";
import { OrganizationsDataTable as DataTable } from "@/features/organizations/components/admin/data-table";
import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("brand");

  const rows = organizations.map((org) => ({
    id: org.id,
    name: org.name,
    slug: org.slug,
    type: "brand" as const,
    createdAt: org.createdAt,
    ownerEmail: org.members[0]?.user.email,
  }));

  return (
    <div className="space-y-4">
      <Heading
        title="Brands"
        description="Manage your brands and users."
      />
      <DataTable
        data={rows}
        basePath="/admin/brands"
        organizationType="brand"
      />
    </div>
  );
}
