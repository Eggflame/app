"use client";

import { CheckCircle, Euro, FileText, Megaphone } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

interface BrandStatsRowProps {
  stats: {
    activeCampaigns: number;
    totalSpend: number;
    deliverablesCompleted: number;
    pendingInvoices: number;
  };
}

export function BrandStatsRow({ stats }: BrandStatsRowProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Active Campaigns"
        value={stats.activeCampaigns}
        icon={Megaphone}
      />
      <StatCard
        title="Total Spend"
        value={`€${(stats.totalSpend / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })}`}
        icon={Euro}
      />
      <StatCard
        title="Deliverables Completed"
        value={stats.deliverablesCompleted}
        icon={CheckCircle}
      />
      <StatCard
        title="Pending Invoices"
        value={stats.pendingInvoices}
        icon={FileText}
      />
    </div>
  );
}
