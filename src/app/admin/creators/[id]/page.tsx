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
import { ChannelsCard } from "@/features/organizations/components/admin/channels-card";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsTable } from "@/features/organizations/components/admin/invitations-table";
import { InviteMemberDialog } from "@/features/organizations/components/admin/invite-member-dialog";
import { MembersTable } from "@/features/organizations/components/admin/members-table";
import {
  getAllOrganizationsByType,
  getOrganizationWithRelationsForCreator,
} from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const creator = await getOrganizationWithRelationsForCreator(id);

  if (!creator) {
    notFound();
  }

  // Fetch available brands for the campaign dialog
  const brands = await getAllOrganizationsByType("brand");

  return (
    <div className="container mx-auto space-y-6">
      <EntityHeader
        id={id}
        name={creator.name}
        slug={creator.slug}
        type={creator.type}
        createdAt={creator.createdAt}
        stats={[
          { label: "members", value: creator.members.length },
          {
            label: "campaigns",
            value: creator.assignedCampaigns.length,
          },
          { label: "channels", value: creator.channels.length },
          {
            label: "pending invitations",
            value: creator.invitations.filter((i) => i.status === "pending")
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
          <div className="grid gap-6">
            <EditOrganizationForm
              initialData={{
                id: creator.id,
                name: creator.name,
                slug: creator.slug,
                type: creator.type,
              }}
            />
            <ChannelsCard
              organizationId={creator.id}
              channels={creator.channels}
            />
          </div>
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {creator.members.length}{" "}
                  {creator.members.length === 1 ? "member" : "members"}
                </CardDescription>
              </div>
              <InviteMemberDialog organizationId={creator.id}>
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Invite Member
                </Button>
              </InviteMemberDialog>
            </CardHeader>
            <CardContent>
              <MembersTable
                members={creator.members}
                organizationId={creator.id}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invitations">
          <Card>
            <CardHeader>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>
                {creator.invitations.length}{" "}
                {creator.invitations.length === 1
                  ? "invitation"
                  : "invitations"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvitationsTable invitations={creator.invitations} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>
                  {creator.assignedCampaigns.length}{" "}
                  {creator.assignedCampaigns.length === 1
                    ? "campaign"
                    : "campaigns"}
                </CardDescription>
              </div>
              <AddCampaignDialog
                brandId={brands[0]?.id || ""}
                creatorId={creator.id}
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
                campaigns={creator.assignedCampaigns}
                relatedLabel="Brand"
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="danger">
          <DeleteOrganizationCard
            organizationId={creator.id}
            organizationName={creator.name}
            type={creator.type}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
