import { Plus } from "lucide-react";
import Link from "next/link";
import { Heading } from "@/components/admin/navigation/heading";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/features/organizations/components/admin/organizations/data-table";
import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("creator");

  const formattedOrganizations = organizations.map((org) => ({
    ...org,
    ownerEmail: org.members[0]?.user.email,
    type: org.type as "brand" | "creator",
  }));

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Creators"
        description="Manage your creators and users."
        action={
          <Button size="lg" asChild>
            <Link href="/admin/creators/new">
              <Plus className="mr-2 h-4 w-4" />
              Add Creator
            </Link>
          </Button>
        }
      />
      <DataTable
        data={formattedOrganizations || []}
        basePath="/admin/creators"
      />
    </div>
  );
}
