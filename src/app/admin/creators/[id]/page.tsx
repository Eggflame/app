import { notFound, redirect } from "next/navigation";
import { BreadcrumbOverride } from "@/components/admin/navigation/breadcrumb-context";
import { Heading } from "@/components/admin/navigation/heading";
import { EditOrganizationForm } from "@/components/admin/organizations/edit-organization-form";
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
      <EditOrganizationForm
        initialData={{
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          type: organization.type,
        }}
        backPath="/admin/creators"
      />
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Members</h2>
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Name</th>
                <th className="px-4 py-2 text-left font-medium">Email</th>
                <th className="px-4 py-2 text-left font-medium">Role</th>
                <th className="px-4 py-2 text-left font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {organization.members.map((member) => (
                <tr key={member.id} className="border-t">
                  <td className="px-4 py-2 font-medium">{member.user.name}</td>
                  <td className="text-muted-foreground px-4 py-2">
                    {member.user.email}
                  </td>
                  <td className="px-4 py-2 capitalize">{member.role}</td>
                  <td className="text-muted-foreground px-4 py-2">
                    {new Date(member.createdAt).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </td>
                </tr>
              ))}
              {organization.members.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="text-muted-foreground px-4 py-6 text-center"
                  >
                    No members yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
