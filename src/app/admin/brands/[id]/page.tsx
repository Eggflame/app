import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddCampaignDialog } from "@/features/campaigns/components/admin/add-campaign-dialog";
import { CampaignsTable } from "@/features/campaigns/components/admin/campaigns-table";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsTable } from "@/features/organizations/components/admin/invitations-table";
import { InviteMemberDialog } from "@/features/organizations/components/admin/invite-member-dialog";
import { MembersTable } from "@/features/organizations/components/admin/members-table";
import { getOrganizationWithRelationsForBrand } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const brand = await getOrganizationWithRelationsForBrand(id);

  if (!brand) {
    notFound();
  }

  return (
    <div className="container mx-auto space-y-6">
      <EntityHeader
        id={id}
        name={brand.name}
        slug={brand.slug}
        type={brand.type}
        createdAt={brand.createdAt}
        stats={[
          { label: "members", value: brand.members.length },
          { label: "campaigns", value: brand.campaigns.length },
          {
            label: "total budget",
            value: `€${brand.campaigns.reduce((sum, c) => sum + (c.budget ?? 0), 0).toLocaleString()}`,
          },
          {
            label: "pending invitations",
            value: brand.invitations.filter((i) => i.status === "pending")
              .length,
          },
        ]}
      />

      <Tabs defaultValue="overview" className="w-full space-y-6">
        <TabsList className="justify-start" variant="line">
          <TabsTrigger value="overview">Profile</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="danger">Danger Zone</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <EditOrganizationForm
            initialData={{
              id: brand.id,
              name: brand.name,
              slug: brand.slug,
              type: brand.type,
            }}
          />
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {brand.members.length}{" "}
                  {brand.members.length === 1 ? "member" : "members"}
                </CardDescription>
              </div>
              <InviteMemberDialog organizationId={brand.id}>
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Invite Member
                </Button>
              </InviteMemberDialog>
            </CardHeader>
            <CardContent>
              <MembersTable members={brand.members} organizationId={brand.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invitations">
          <Card>
            <CardHeader>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>
                {brand.invitations.length}{" "}
                {brand.invitations.length === 1 ? "invitation" : "invitations"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvitationsTable invitations={brand.invitations} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>
                  {brand.campaigns.length}{" "}
                  {brand.campaigns.length === 1 ? "campaign" : "campaigns"}
                </CardDescription>
              </div>
              <AddCampaignDialog brandId={brand.id}>
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  New Campaign
                </Button>
              </AddCampaignDialog>
            </CardHeader>
            <CardContent>
              <CampaignsTable
                campaigns={brand.campaigns}
                relatedLabel="Creator"
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="danger">
          <DeleteOrganizationCard
            organizationId={brand.id}
            organizationName={brand.name}
            type={brand.type}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
