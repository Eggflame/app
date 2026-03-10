import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/admin/shared/entity-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddCampaignDialog } from "@/features/campaigns/components/admin/campaigns/add-campaign-dialog";
import { CampaignsTable } from "@/features/campaigns/components/admin/campaigns/campaigns-table";
import { OrgApiKeysTable } from "@/features/developer/components/org-apikeys-table";
import { getApiKeysByUserIds } from "@/features/developer/db";
import { ChannelsCard } from "@/features/organizations/components/admin/organizations/channels-card";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/organizations/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/organizations/edit-organization-form";
import { InvitationsTable } from "@/features/organizations/components/admin/organizations/invitations-table";
import { InviteMemberDialog } from "@/features/organizations/components/admin/organizations/invite-member-dialog";
import { MembersTable } from "@/features/organizations/components/admin/organizations/members-table";
import {
  getAllOrganizationsByType,
  getOrganizationWithRelationsForCreator,
} from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const organization = await getOrganizationWithRelationsForCreator(id);

  if (!organization) {
    notFound();
  }

  const memberUserIds = organization.members.map((m) => m.user.id);
  const orgApiKeys = memberUserIds.length
    ? await getApiKeysByUserIds(memberUserIds)
    : [];

  // Fetch available brands for the campaign dialog
  const brands = await getAllOrganizationsByType("brand");

  return (
    <div className="container mx-auto space-y-6">
      <EntityHeader
        id={id}
        name={organization.name}
        slug={organization.slug}
        type={organization.type}
        createdAt={organization.createdAt}
      />

      <Tabs defaultValue="overview" className="w-full space-y-6">
        <TabsList
          variant="line"
          className="w-full justify-start border-b border-border p-0"
        >
          <TabsTrigger value="overview">Profile</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="apikeys">API Keys</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-6 lg:grid-cols-2">
            <EditOrganizationForm
              initialData={{
                id: organization.id,
                name: organization.name,
                slug: organization.slug,
                type: organization.type,
              }}
            />
            <ChannelsCard
              organizationId={organization.id}
              channels={organization.channels}
            />
            <DeleteOrganizationCard
              organizationId={organization.id}
              organizationName={organization.name}
              type={organization.type}
            />
          </div>
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {organization.members.length}{" "}
                  {organization.members.length === 1 ? "member" : "members"}
                </CardDescription>
              </div>
              <InviteMemberDialog organizationId={organization.id}>
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Invite Member
                </Button>
              </InviteMemberDialog>
            </CardHeader>
            <CardContent>
              <MembersTable
                members={organization.members}
                organizationId={organization.id}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invitations">
          <Card>
            <CardHeader>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>
                {organization.invitations.length}{" "}
                {organization.invitations.length === 1
                  ? "invitation"
                  : "invitations"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvitationsTable invitations={organization.invitations} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="apikeys">
          <Card>
            <CardHeader>
              <CardTitle>API Keys</CardTitle>
              <CardDescription>
                {orgApiKeys.length} API{" "}
                {orgApiKeys.length === 1 ? "key" : "keys"} from organization
                members
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OrgApiKeysTable apiKeys={orgApiKeys} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>
                  {organization.assignedCampaigns.length}{" "}
                  {organization.assignedCampaigns.length === 1
                    ? "campaign"
                    : "campaigns"}
                </CardDescription>
              </div>
              <AddCampaignDialog
                organizationId={brands[0]?.id || ""}
                creatorId={organization.id}
                brands={brands}
              >
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  New Campaign
                </Button>
              </AddCampaignDialog>
            </CardHeader>
            <CardContent>
              <CampaignsTable
                campaigns={organization.assignedCampaigns}
                relatedLabel="Brand"
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
