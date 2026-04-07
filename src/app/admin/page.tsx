import { format } from "date-fns";
import {
  Building2,
  MonitorSmartphone,
  Users,
  Wallpaper,
  Workflow,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { StatCard } from "@/components/shared/admin/dashboard/stat-card";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  countActiveSessions,
  countUsers,
  getRecentUsers,
} from "@/features/auth/db";
import {
  countCampaigns,
  countDeliverables,
  getRecentCampaigns,
} from "@/features/campaigns/db";
import { countOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

async function AdminPage() {
  await requireAdmin();

  const [
    userCount,
    brandCount,
    creatorCount,
    campaignCount,
    deliverableCount,
    sessionCount,
    recentUsers,
    recentCampaigns,
  ] = await Promise.all([
    countUsers(),
    countOrganizationsByType("brand"),
    countOrganizationsByType("creator"),
    countCampaigns(),
    countDeliverables(),
    countActiveSessions(),
    getRecentUsers(5),
    getRecentCampaigns(5),
  ]);

  const today = format(new Date(), "EEEE, MMMM d, yyyy");

  return (
    <div className="container mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome back
        </h1>
        <p className="text-muted-foreground">{today}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Users"
          value={userCount}
          icon={Users}
          description="Total registered"
        />
        <StatCard
          title="Brands"
          value={brandCount}
          icon={Building2}
          description="Total organizations"
        />
        <StatCard
          title="Creators"
          value={creatorCount}
          icon={Wallpaper}
          description="Total creators"
        />
        <StatCard
          title="Campaigns"
          value={campaignCount}
          icon={Workflow}
          description="All campaigns"
        />
        <StatCard
          title="Deliverables"
          value={deliverableCount}
          icon={Zap}
          description="All deliverables"
        />
        <StatCard
          title="Active Sessions"
          value={sessionCount}
          icon={MonitorSmartphone}
          description="Currently active"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Users</CardTitle>
            <CardDescription>Last 5 users created</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentUsers.map((user) => (
                <Link
                  key={user.id}
                  href={`/admin/users/${user.id}`}
                  className="flex items-center justify-between rounded-md border p-3 transition-colors hover:bg-muted/50"
                >
                  <div>
                    <div className="font-medium">{user.name || "—"}</div>
                    <div className="text-sm text-muted-foreground">
                      {user.email}
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {format(new Date(user.createdAt), "MMM d, yyyy")}
                  </div>
                </Link>
              ))}
              {recentUsers.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No users yet.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Campaigns</CardTitle>
            <CardDescription>Last 5 campaigns created</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentCampaigns.map((campaign) => (
                <Link
                  key={campaign.id}
                  href={`/admin/campaigns/${campaign.id}`}
                  className="flex items-center justify-between rounded-md border p-3 transition-colors hover:bg-muted/50"
                >
                  <div>
                    <div className="font-medium">{campaign.name}</div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      {campaign.brand.name}
                      <Badge variant="outline" className="capitalize text-xs">
                        {campaign.status}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {format(new Date(campaign.createdAt), "MMM d, yyyy")}
                  </div>
                </Link>
              ))}
              {recentCampaigns.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No campaigns yet.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default AdminPage;
