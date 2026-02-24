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

export default async function CreatorDetailPage({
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
    where: { id, type: "creator" },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      channels: {
        orderBy: { createdAt: "desc" },
      },
      assignedCampaigns: {
        include: {
          brand: { select: { name: true } },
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

      {/* Overview — full width */}
      <Card>
        <CardContent className="pt-6">
          <EditOrganizationForm
            initialData={{
              id: organization.id,
              name: organization.name,
              slug: organization.slug,
              type: organization.type,
            }}
            channels={organization.channels}
          />
        </CardContent>
      </Card>

      {/* Members — full width */}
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

      {/* Campaigns — full width */}
      <Card>
        <CardHeader>
          <CardTitle>Campaigns</CardTitle>
          <CardDescription>
            {organization.assignedCampaigns.length}{" "}
            {organization.assignedCampaigns.length === 1
              ? "campaign"
              : "campaigns"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CampaignsTable
            campaigns={organization.assignedCampaigns}
            relatedLabel="Brand"
          />
        </CardContent>
      </Card>
    </div>
  );
}
