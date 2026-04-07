import { format } from "date-fns";
import {
  ArrowRight,
  Building2,
  Users,
  Wallpaper,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { StatCard } from "@/components/shared/admin/dashboard/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { countUsers, getRecentUsers } from "@/features/auth/db";
import { countCampaigns, getRecentCampaigns } from "@/features/campaigns/db";
import { countOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

async function AdminPage() {
  const auth = await requireAdmin();

  const [
    userCount,
    brandCount,
    creatorCount,
    campaignCount,
    recentUsers,
    recentCampaigns,
  ] = await Promise.all([
    countUsers(),
    countOrganizationsByType("brand"),
    countOrganizationsByType("creator"),
    countCampaigns(),
    getRecentUsers(5),
    getRecentCampaigns(5),
  ]);

  const today = format(new Date(), "EEEE, MMMM d, yyyy");
  const firstName = auth.user.name?.split(" ")[0] || "there";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome back, {firstName}
        </h1>
        <p className="text-muted-foreground text-sm mt-0.5">{today}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>Recent Users</CardTitle>
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="text-muted-foreground"
            >
              <Link href="/admin/users">
                View all
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border/60">
              {recentUsers.map((user) => (
                <Link
                  key={user.id}
                  href={`/admin/users/${user.id}`}
                  className="flex items-center justify-between py-3 first:pt-0 last:pb-0 transition-colors hover:bg-muted/30 -mx-2 px-2 rounded-md"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                      {(user.name || user.email).slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {user.name || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {user.email}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {format(new Date(user.createdAt), "MMM d")}
                  </div>
                </Link>
              ))}
              {recentUsers.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No users yet.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>Recent Campaigns</CardTitle>
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="text-muted-foreground"
            >
              <Link href="/admin/campaigns">
                View all
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border/60">
              {recentCampaigns.map((campaign) => (
                <Link
                  key={campaign.id}
                  href={`/admin/campaigns/${campaign.id}`}
                  className="flex items-center justify-between py-3 first:pt-0 last:pb-0 transition-colors hover:bg-muted/30 -mx-2 px-2 rounded-md"
                >
                  <div>
                    <div className="text-sm font-medium">{campaign.name}</div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                      {campaign.brand.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={campaign.status} />
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(campaign.createdAt), "MMM d")}
                    </span>
                  </div>
                </Link>
              ))}
              {recentCampaigns.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-6">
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
