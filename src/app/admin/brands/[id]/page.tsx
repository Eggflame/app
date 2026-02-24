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

export default async function EditBrandPage({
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
      <BreadcrumbOverride segment={id} label={organization.name} />
      <Heading
        title={organization.name}
        description={`Brand · ${organization.slug}`}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>Update the brand name and slug.</CardDescription>
          </CardHeader>
          <CardContent>
            <EditOrganizationForm
              initialData={{
                id: organization.id,
                name: organization.name,
                slug: organization.slug,
                type: organization.type,
              }}
              backPath="/admin/brands"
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

      {/* Campaigns */}
      <Card>
        <CardHeader>
          <CardTitle>Campaigns</CardTitle>
          <CardDescription>
            {organization.campaigns.length}{" "}
            {organization.campaigns.length === 1 ? "campaign" : "campaigns"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Creator</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Budget</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organization.campaigns.map((campaign) => (
                  <TableRow key={campaign.id}>
                    <TableCell className="font-medium">
                      {campaign.name}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {campaign.creator?.name || "—"}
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
                {organization.campaigns.length === 0 && (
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
    </div>
  );
}
