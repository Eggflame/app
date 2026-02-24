import { format } from "date-fns";
import { notFound, redirect } from "next/navigation";
import { BreadcrumbOverride } from "@/components/admin/navigation/breadcrumb-context";
import { Heading } from "@/components/admin/navigation/heading";
import { EditOrganizationForm } from "@/components/admin/organizations/edit-organization-form";
import { MembersTable } from "@/components/admin/organizations/members-table";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function EditCreatorPage({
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
      deliverables: {
        include: {
          campaign: { select: { name: true } },
          channel: { select: { platform: true, handle: true } },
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
      <BreadcrumbOverride segment={id} label={organization.name} />
      <Heading
        title={organization.name}
        description={`Creator · ${organization.slug}`}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>Update the creator name and slug.</CardDescription>
          </CardHeader>
          <CardContent>
            <EditOrganizationForm
              initialData={{
                id: organization.id,
                name: organization.name,
                slug: organization.slug,
                type: organization.type,
              }}
              backPath="/admin/creators"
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

      {/* Channels */}
      <Card>
        <CardHeader>
          <CardTitle>Channels</CardTitle>
          <CardDescription>
            {organization.channels.length}{" "}
            {organization.channels.length === 1 ? "channel" : "channels"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Platform</TableHead>
                  <TableHead>Handle</TableHead>
                  <TableHead>URL</TableHead>
                  <TableHead className="text-right">Added</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organization.channels.map((channel) => (
                  <TableRow key={channel.id}>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {channel.platform}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      {channel.handle}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {channel.url ? (
                        <a
                          href={channel.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-foreground underline underline-offset-4"
                        >
                          {channel.url}
                        </a>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {format(new Date(channel.createdAt), "MMM d, yyyy")}
                    </TableCell>
                  </TableRow>
                ))}
                {organization.channels.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-muted-foreground h-24 text-center"
                    >
                      No channels yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Campaigns */}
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
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Brand</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Budget</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organization.assignedCampaigns.map((campaign) => (
                  <TableRow key={campaign.id}>
                    <TableCell className="font-medium">
                      {campaign.name}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {campaign.brand?.name || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {campaign.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {campaign.budget
                        ? `€${campaign.budget.toLocaleString()}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {format(new Date(campaign.createdAt), "MMM d, yyyy")}
                    </TableCell>
                  </TableRow>
                ))}
                {organization.assignedCampaigns.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-muted-foreground h-24 text-center"
                    >
                      No campaigns yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Deliverables */}
      <Card>
        <CardHeader>
          <CardTitle>Deliverables</CardTitle>
          <CardDescription>
            {organization.deliverables.length}{" "}
            {organization.deliverables.length === 1
              ? "deliverable"
              : "deliverables"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organization.deliverables.map((deliverable) => (
                  <TableRow key={deliverable.id}>
                    <TableCell className="font-medium">
                      {deliverable.title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {deliverable.campaign?.name || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {deliverable.channel
                        ? `${deliverable.channel.platform} · ${deliverable.channel.handle}`
                        : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {deliverable.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {deliverable.amount
                        ? `€${deliverable.amount.toLocaleString()}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {deliverable.dueDate
                        ? format(new Date(deliverable.dueDate), "MMM d, yyyy")
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
                {organization.deliverables.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-muted-foreground h-24 text-center"
                    >
                      No deliverables yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
