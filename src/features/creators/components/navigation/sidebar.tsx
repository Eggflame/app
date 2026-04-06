"use client";

import {
  BanknoteArrowDown,
  LayoutDashboard,
  Milestone,
  Users,
  Workflow,
} from "lucide-react";
import type * as React from "react";
import { DashboardSidebar } from "@/components/shared/navigation/dashboard-sidebar";
import type { Sidebar } from "@/components/ui/sidebar";

const navItems = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Campaigns",
    url: "/dashboard/campaigns",
    icon: Workflow,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Deliverables",
    url: "/dashboard/deliverables",
    icon: Milestone,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Payouts",
    url: "/dashboard/payouts",
    icon: BanknoteArrowDown,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Members",
    url: "/dashboard/members",
    icon: Users,
    items: [] as { title: string; url: string }[],
  },
];

export function CreatorSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  return (
    <DashboardSidebar navItems={navItems} homeUrl="/dashboard" {...props} />
  );
}
