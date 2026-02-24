import { notFound, redirect } from "next/navigation";
import { EditOrganizationForm } from "@/components/admin/organizations/edit-organization-form";
import { MembersTable } from "@/components/admin/organizations/members-table";
import { CampaignsTable } from "@/components/admin/shared/campaigns-table";
import { EntityHeader } from "@/components/admin/shared/entity-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  const { id } = await params;

  const organization = await db.organization.findFirst({
    where: { id, type: "brand" },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      campaigns: {
        include: {
          creator: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!organization) {
    notFound();
  }

  return (
    <div className="container mx-auto space-y-6">
      <EntityHeader
        id={id}
        name={organization.name}
        slug={organization.slug}
        type={organization.type}
        createdAt={organization.createdAt}
      />

      {/* Details + Members — two columns */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="pt-6">
            <EditOrganizationForm
              initialData={{
                id: organization.id,
                name: organization.name,
                slug: organization.slug,
                type: organization.type,
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Members</CardTitle>
            <CardDescription>
              {organization.members.length}{" "}
              {organization.members.length === 1 ? "member" : "members"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MembersTable
              members={organization.members}
              organizationId={organization.id}
            />
          </CardContent>
        </Card>
      </div>

      {/* Campaigns — full width */}
      <Card>
        <CardHeader>
          <CardTitle>Campaigns</CardTitle>
          <CardDescription>
            {organization.campaigns.length}{" "}
            {organization.campaigns.length === 1 ? "campaign" : "campaigns"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CampaignsTable
            campaigns={organization.campaigns}
            relatedLabel="Creator"
          />
        </CardContent>
      </Card>
    </div>
  );
}
