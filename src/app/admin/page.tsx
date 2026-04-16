import { formatDistanceToNow } from "date-fns";
import {
  ArrowRight,
  Banknote,
  Check,
  CircleDollarSign,
  FileText,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  countActiveCampaigns,
  getRecentCampaigns,
} from "@/features/campaigns/db";
import {
  type EnrichedInvoice,
  getAllInvoices,
  toEnrichedInvoices,
} from "@/features/invoices/db";
import { countPendingPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

async function AdminPage() {
  const auth = await requireAdmin();

  const [activeCampaigns, invoices, pendingPayouts, recentCampaigns] =
    await Promise.all([
      countActiveCampaigns(),
      getAllInvoices().then(toEnrichedInvoices),
      countPendingPayouts(),
      getRecentCampaigns(5),
    ]);

  const unpaidInvoices = invoices.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  );

  const totalInvoiced = invoices.reduce((sum, inv) => sum + inv.amountDue, 0);
  const currency = invoices[0]?.currency ?? "eur";

  const firstName = auth.user.name?.split(" ")[0] || "there";

  const actionItems = buildActionItems(unpaidInvoices, pendingPayouts);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome back, {firstName}
        </h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Here&apos;s what&apos;s happening across your platform.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Active Campaigns"
          value={activeCampaigns}
          icon={Workflow}
          description="Currently running"
          href="/admin/campaigns"
        />
        <StatCard
          title="Unpaid Invoices"
          value={unpaidInvoices.length}
          icon={FileText}
          description="Awaiting payment"
          href="/admin/invoices"
        />
        <StatCard
          title="Pending Payouts"
          value={pendingPayouts}
          icon={Banknote}
          description="Awaiting release"
          href="/admin/payouts"
        />
        <StatCard
          title="Total Invoiced"
          value={formatCurrency(totalInvoiced, currency)}
          icon={CircleDollarSign}
          description="All time"
          href="/admin/invoices"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Campaigns</CardTitle>
            <Link
              href="/admin/campaigns"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentCampaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No campaigns yet. Create your first campaign to get started.
              </p>
            ) : (
              <div className="space-y-1">
                {recentCampaigns.map((campaign) => (
                  <Link
                    key={campaign.id}
                    href={`/admin/campaigns/${campaign.id}`}
                    className="flex items-center justify-between rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/50 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium text-muted-foreground">
                        {campaign.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {campaign.name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {campaign.brand.name}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusBadge status={campaign.status} />
                      <span className="text-xs text-muted-foreground hidden sm:block">
                        {formatDistanceToNow(campaign.createdAt, {
                          addSuffix: true,
                        })}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Needs Attention</CardTitle>
          </CardHeader>
          <CardContent>
            {actionItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/10 mb-3">
                  <Check className="h-5 w-5 text-success" />
                </div>
                <p className="text-sm font-medium">All caught up</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Nothing requires your attention right now.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {actionItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/50 group"
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.bgColor}`}
                    >
                      <item.icon className={`h-4 w-4 ${item.iconColor}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function buildActionItems(
  unpaidInvoices: EnrichedInvoice[],
  pendingPayouts: number,
) {
  const items: {
    title: string;
    description: string;
    href: string;
    icon: typeof FileText;
    bgColor: string;
    iconColor: string;
  }[] = [];

  if (unpaidInvoices.length > 0) {
    const total = unpaidInvoices.reduce((sum, inv) => sum + inv.amountDue, 0);
    const currency = unpaidInvoices[0]?.currency ?? "eur";
    items.push({
      title: `${unpaidInvoices.length} unpaid invoice${unpaidInvoices.length === 1 ? "" : "s"}`,
      description: `${formatCurrency(total, currency)} outstanding`,
      href: "/admin/invoices",
      icon: FileText,
      bgColor: "bg-warning/10",
      iconColor: "text-warning",
    });
  }

  if (pendingPayouts > 0) {
    items.push({
      title: `${pendingPayouts} pending payout${pendingPayouts === 1 ? "" : "s"}`,
      description: "Ready to release to creators",
      href: "/admin/payouts",
      icon: Banknote,
      bgColor: "bg-info/10",
      iconColor: "text-info",
    });
  }

  return items;
}

export default AdminPage;
