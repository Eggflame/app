import { format } from "date-fns";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/admin/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/admin/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BanUserCard } from "@/features/auth/components/admin/users/ban-user-card";
import { DeleteUserCard } from "@/features/auth/components/admin/users/delete-user-card";
import { EditUserForm } from "@/features/auth/components/admin/users/edit-user-form";
import { ImpersonateButton } from "@/features/auth/components/admin/users/impersonate-button";
import { UserOrgsTable } from "@/features/auth/components/admin/users/user-orgs-table";
import { UserSessionsTable } from "@/features/auth/components/admin/users/user-sessions-table";
import { getAdminUserWithRelations } from "@/features/auth/db";
import { UserApiKeysTable } from "@/features/developer/components/user-apikeys-table";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const user = await getAdminUserWithRelations(id);

  if (!user) {
    notFound();
  }

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={user.name || user.email} />

      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {user.name || "—"}
            </h1>
            <StatusBadge status={user.role || "user"} />
            {user.banned && <Badge variant="destructive">Banned</Badge>}
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {user.email} · Joined{" "}
            {format(new Date(user.createdAt), "MMM d, yyyy")}
          </p>
        </div>
        <ImpersonateButton userId={user.id} />
      </div>

      <Tabs defaultValue="profile" className="w-full space-y-6">
        <TabsList
          variant="line"
          className="w-full justify-start border-b border-border p-0"
        >
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="sessions">
            Sessions ({user.sessions.length})
          </TabsTrigger>
          <TabsTrigger value="apikeys">
            API Keys ({user.apikeys.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <div className="grid gap-6 lg:grid-cols-2">
            <EditUserForm
              user={{
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
              }}
            />
            <div className="space-y-6">
              <BanUserCard
                userId={user.id}
                banned={user.banned}
                banReason={user.banReason}
                banExpires={user.banExpires}
              />
              <DeleteUserCard
                userId={user.id}
                userName={user.name || user.email}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="organizations">
          <Card>
            <CardHeader>
              <CardTitle>Organizations</CardTitle>
              <CardDescription>
                {user.members.length}{" "}
                {user.members.length === 1 ? "organization" : "organizations"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UserOrgsTable memberships={user.members} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardHeader>
              <CardTitle>Active Sessions</CardTitle>
              <CardDescription>
                {user.sessions.length} active{" "}
                {user.sessions.length === 1 ? "session" : "sessions"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UserSessionsTable sessions={user.sessions} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="apikeys">
          <Card>
            <CardHeader>
              <CardTitle>API Keys</CardTitle>
              <CardDescription>
                {user.apikeys.length} API{" "}
                {user.apikeys.length === 1 ? "key" : "keys"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UserApiKeysTable apiKeys={user.apikeys} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
