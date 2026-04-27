import { Banknote, FileText } from "lucide-react";
import {
  type AttentionItem,
  NeedsAttentionCard,
} from "@/components/shared/admin/dashboard/needs-attention-card";
import { RecentCampaignsCard } from "@/components/shared/admin/dashboard/recent-campaigns-card";
import { getRecentCampaigns } from "@/features/campaigns/db";
import {
  type EnrichedInvoice,
  getAllInvoices,
  toEnrichedInvoices,
} from "@/features/invoices/db";
import { countPendingPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";

async function AdminPage() {
  const auth = await requireAdmin();

  const [invoices, pendingPayouts, recentCampaigns] = await Promise.all([
    getAllInvoices().then(toEnrichedInvoices),
    countPendingPayouts(),
    getRecentCampaigns(5),
  ]);

  const unpaidInvoices = invoices.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  );

  const firstName = auth.user.name?.split(" ")[0] || "there";

  const actionItems = buildActionItems(unpaidInvoices, pendingPayouts);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome back, {firstName}
        </h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Here&apos;s what needs your attention today.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <NeedsAttentionCard items={actionItems} />
        </div>
        <div className="lg:col-span-3">
          <RecentCampaignsCard campaigns={recentCampaigns} />
        </div>
      </div>
    </div>
  );
}

function buildActionItems(
  unpaidInvoices: EnrichedInvoice[],
  pendingPayouts: number,
): AttentionItem[] {
  const items: AttentionItem[] = [];

  if (unpaidInvoices.length > 0) {
    const total = unpaidInvoices.reduce((sum, inv) => sum + inv.amountDue, 0);
    const currency = unpaidInvoices[0]?.currency ?? "eur";
    items.push({
      title: `${unpaidInvoices.length} unpaid invoice${unpaidInvoices.length === 1 ? "" : "s"}`,
      description: `${formatCurrency(total, currency)} outstanding`,
      href: "/admin/invoices?status=draft,open",
      icon: FileText,
      bgColor: "bg-warning/10",
      iconColor: "text-warning",
    });
  }

  if (pendingPayouts > 0) {
    items.push({
      title: `${pendingPayouts} pending payout${pendingPayouts === 1 ? "" : "s"}`,
      description: "Ready to release to creators",
      href: "/admin/payouts?payoutStatus=pending",
      icon: Banknote,
      bgColor: "bg-info/10",
      iconColor: "text-info",
    });
  }

  return items;
}

export default AdminPage;
