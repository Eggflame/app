import { format } from "date-fns";
import { Banknote, FileText, Workflow } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { countActiveCampaigns } from "@/features/campaigns/db";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { countPendingPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";

async function AdminPage() {
  const auth = await requireAdmin();

  const [activeCampaigns, invoices, pendingPayouts] = await Promise.all([
    countActiveCampaigns(),
    getAllInvoices().then(toEnrichedInvoices),
    countPendingPayouts(),
  ]);

  const unpaidInvoices = invoices.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  ).length;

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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Active Campaigns"
          value={activeCampaigns}
          icon={Workflow}
          description="Currently running"
          href="/admin/campaigns"
        />
        <StatCard
          title="Unpaid Invoices"
          value={unpaidInvoices}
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
      </div>
    </div>
  );
}

export default AdminPage;
