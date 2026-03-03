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
import { StatCard } from "@/components/admin/dashboard/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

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
    db.user.count(),
    db.organization.count({ where: { type: "brand" } }),
    db.organization.count({ where: { type: "creator" } }),
    db.campaign.count(),
    db.deliverable.count(),
    db.session.count({ where: { expiresAt: { gt: new Date() } } }),
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, name: true, email: true, createdAt: true },
    }),
    db.campaign.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        brand: { select: { name: true } },
      },
    }),
  ]);

  return (
    <div className="container mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Overview of your platform</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Users" value={userCount} icon={Users} />
        <StatCard title="Brands" value={brandCount} icon={Building2} />
        <StatCard title="Creators" value={creatorCount} icon={Wallpaper} />
        <StatCard title="Campaigns" value={campaignCount} icon={Workflow} />
        <StatCard
          title="Deliverables"
          value={deliverableCount}
          icon={Zap}
        />
        <StatCard
          title="Active Sessions"
          value={sessionCount}
          icon={MonitorSmartphone}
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
                <div
                  key={campaign.id}
                  className="flex items-center justify-between rounded-md border p-3"
                >
                  <div>
                    <div className="font-medium">{campaign.name}</div>
                    <div className="text-sm text-muted-foreground">
                      {campaign.brand.name} · {campaign.status}
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {format(new Date(campaign.createdAt), "MMM d, yyyy")}
                  </div>
                </div>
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
