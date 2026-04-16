import { Clock, Euro, Megaphone } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { formatCurrency } from "@/lib/format";

interface CreatorStatsRowProps {
  stats: {
    totalEarned: number;
    pendingPayouts: number;
    activeCampaigns: number;
  };
}

export function CreatorStatsRow({ stats }: CreatorStatsRowProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard
        title="Total Earned"
        value={formatCurrency(stats.totalEarned)}
        icon={Euro}
      />
      <StatCard
        title="Pending Payouts"
        value={formatCurrency(stats.pendingPayouts)}
        icon={Clock}
      />
      <StatCard
        title="Active Campaigns"
        value={stats.activeCampaigns}
        icon={Megaphone}
      />
    </div>
  );
}
