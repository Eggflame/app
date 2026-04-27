import { Heading } from "@/components/shared/navigation/heading";
import { OrganizationsDataTable as DataTable } from "@/features/admins/components/data-table";
import { getBrandsWithMembers } from "@/features/brands/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getBrandsWithMembers();

  const rows = organizations.map((org) => ({
    id: org.id,
    name: org.name,
    slug: org.slug,
    type: "brand" as const,
    createdAt: org.createdAt,
    ownerEmail: org.members[0]?.user.email,
  }));

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Brands" description="Manage your brands and users." />
      <DataTable
        data={rows}
        basePath="/admin/brands"
        organizationType="brand"
      />
    </div>
  );
}
