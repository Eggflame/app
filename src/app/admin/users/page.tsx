import { CheckCircle2, Shield, Users } from "lucide-react";
import { headers } from "next/headers";
import { Heading } from "@/components/shared/navigation/heading";
import { StatCard } from "@/components/shared/stat-card";
import { UsersDataTable as DataTable } from "@/features/auth/components/admin/data-table";
import { ExportUsersCsvButton } from "@/features/auth/components/admin/export-users-csv-button";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/auth-helpers";
import { db } from "@/lib/prisma";

export default async function UsersPage() {
  await requireAdmin();

  const { users } = await auth.api.listUsers({
    query: { limit: 500 },
    headers: await headers(),
  });

  const members = await db.member.findMany({
    select: {
      userId: true,
      organization: { select: { name: true } },
    },
  });

  const orgMap = new Map(members.map((m) => [m.userId, m.organization.name]));

  const formattedUsers = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    banned: user.banned,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    organization: orgMap.get(user.id) ?? null,
  }));

  const totalUsers = formattedUsers.length;
  const admins = formattedUsers.filter((u) => u.role === "admin").length;
  const verified = formattedUsers.filter((u) => u.emailVerified).length;

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Users"
        description="Manage all platform users."
        action={<ExportUsersCsvButton />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Total Users" value={totalUsers} icon={Users} />
        <StatCard title="Admins" value={admins} icon={Shield} />
        <StatCard title="Verified" value={verified} icon={CheckCircle2} />
      </div>

      <DataTable data={formattedUsers} basePath="/admin/users" />
    </div>
  );
}
