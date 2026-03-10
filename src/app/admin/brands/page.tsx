import { Plus } from "lucide-react";
import Link from "next/link";
import { Heading } from "@/components/admin/navigation/heading";
import { DataTable } from "@/components/admin/organizations/data-table";
import { Button } from "@/components/ui/button";
import { getOrganizationsWithMembers } from "@/db/organizations";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("brand");

  const formattedOrganizations = organizations.map((org) => ({
    ...org,
    ownerEmail: org.members[0]?.user.email,
    type: org.type as "brand" | "creator",
  }));

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Brands"
        description="Manage your brands and users."
        action={
          <Button size="lg" asChild>
            <Link href="/admin/brands/new">
              <Plus className="mr-2 h-4 w-4" />
              Add Brand
            </Link>
          </Button>
        }
      />
      <DataTable data={formattedOrganizations || []} basePath="/admin/brands" />
    </div>
  );
}
