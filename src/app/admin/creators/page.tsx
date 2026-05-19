import { Heading } from "@/components/shared/navigation/heading";
import { OrganizationsDataTable as DataTable } from "@/features/admins/components/data-table";
import { requireAdmin } from "@/lib/auth-helpers";
import { db } from "@/lib/prisma";

export default async function OrganizationsPage() {
  await requireAdmin();

  const creators = await db.creator.findMany({
    select: {
      stripeVerified: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          createdAt: true,
          members: {
            where: { role: "owner" },
            select: { user: { select: { email: true } } },
          },
        },
      },
    },
  });

  const rows = creators.map((creator) => ({
    id: creator.organization.id,
    name: creator.organization.name,
    slug: creator.organization.slug,
    type: "creator" as const,
    createdAt: creator.organization.createdAt,
    ownerEmail: creator.organization.members[0]?.user.email,
    stripeVerified: creator.stripeVerified,
  }));

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Creators" description="Manage your creators and users." />
      <DataTable
        data={rows}
        basePath="/admin/creators"
        organizationType="creator"
      />
    </div>
  );
}
