import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Heading } from "@/components/admin/navigation/heading";
import { DataTable } from "@/components/admin/organizations/data-table";
import { Button } from "@/components/ui/button";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function OrganizationsPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  const organizations = await db.organization.findMany({
    where: {
      type: {
        equals: "creator",
      },
    },
    include: {
      members: {
        where: {
          role: "owner",
        },
        include: {
          user: true,
        },
      },
    },
  });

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
