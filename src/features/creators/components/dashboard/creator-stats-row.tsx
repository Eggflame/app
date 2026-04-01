"use client";

import { CalendarDays, Clock, Euro, Megaphone } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

interface CreatorStatsRowProps {
  stats: {
    totalEarned: number;
    pendingPayouts: number;
    activeCampaigns: number;
    deliverablesDueThisMonth: number;
  };
}

function formatEur(amountCents: number) {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amountCents / 100);
}

export function CreatorStatsRow({ stats }: CreatorStatsRowProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Total Earned"
        value={formatEur(stats.totalEarned)}
        icon={Euro}
      />
      <StatCard
        title="Pending Payouts"
        value={formatEur(stats.pendingPayouts)}
        icon={Clock}
      />
      <StatCard
        title="Active Campaigns"
        value={stats.activeCampaigns}
        icon={Megaphone}
      />
      <StatCard
        title="Due This Month"
        value={stats.deliverablesDueThisMonth}
        icon={CalendarDays}
      />
    </div>
  );
}
