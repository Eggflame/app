import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeleteUserSection } from "@/features/auth/components/admin/delete-user-section";
import { EditUserForm } from "@/features/auth/components/admin/edit-user-form";
import { UserSessionsSection } from "@/features/auth/components/admin/user-sessions-section";
import { getAdminUserWithRelations } from "@/features/auth/db";
import { requireAdmin } from "@/lib/auth-helpers";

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

      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 dark:bg-primary/15 dark:ring-primary/20">
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {(user.name || user.email).slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {user.name || "—"}
            </h1>
            <Badge
              variant="secondary"
              className="shrink-0 text-[10px] uppercase tracking-[0.08em] font-medium px-1.5 py-0 h-[18px]"
            >
              {user.role || "user"}
            </Badge>
            {user.banned && (
              <Badge variant="destructive" className="shrink-0">
                Banned
              </Badge>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="font-mono text-foreground/70">{user.email}</span>
          </div>
        </div>
      </div>

      <AnimatedTabs defaultValue="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="sessions">
              Sessions
              <TabCount>{user.sessions.length}</TabCount>
            </TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <div className="space-y-8">
            <EditUserForm
              user={{
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
              }}
            />
            <Separator />
            <DeleteUserSection
              userId={user.id}
              userName={user.name || user.email}
            />
          </div>
        </AnimatedTabsContent>

        <AnimatedTabsContent value="sessions">
          <UserSessionsSection sessions={user.sessions} />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
