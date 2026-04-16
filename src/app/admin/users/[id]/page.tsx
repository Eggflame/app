import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeleteUserCard } from "@/features/auth/components/admin/delete-user-card";
import { EditUserForm } from "@/features/auth/components/admin/edit-user-form";
import { UserOrgsTable } from "@/features/auth/components/admin/user-orgs-table";
import { UserSessionsTable } from "@/features/auth/components/admin/user-sessions-table";
import { getAdminUserWithRelations } from "@/features/auth/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getLocale } from "@/lib/locale";

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const [user, locale] = await Promise.all([
    getAdminUserWithRelations(id),
    getLocale(),
  ]);

  if (!user) {
    notFound();
  }

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={user.name || user.email} />
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
          <span className="text-sm font-semibold text-primary">
            {(user.name || user.email).slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {user.name || "—"}
            </h1>
            <Badge variant="outline">{user.role || "user"}</Badge>
            {user.banned && <Badge variant="destructive">Banned</Badge>}
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            {user.email} · Joined{" "}
            {formatDate(user.createdAt, { locale })}
          </p>
        </div>
      </div>

      <AnimatedTabs defaultValue="profile" className="w-full space-y-6">
        <TabsList className="justify-start" variant="line">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="sessions">
            Sessions ({user.sessions.length})
          </TabsTrigger>
          <TabsTrigger value="danger">Danger Zone</TabsTrigger>
        </TabsList>

        <AnimatedTabsContent value="profile">
          <EditUserForm
            user={{
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
            }}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="organizations">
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
        </AnimatedTabsContent>

        <AnimatedTabsContent value="sessions">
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
        </AnimatedTabsContent>

        <AnimatedTabsContent value="danger">
          <DeleteUserCard userId={user.id} userName={user.name || user.email} />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
