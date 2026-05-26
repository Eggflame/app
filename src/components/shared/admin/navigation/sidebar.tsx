"use client";

import {
  BanknoteArrowDown,
  Building2,
  Home,
  Settings,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Suspense } from "react";
import Brand from "@/components/shared/navigation/brand";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";

const navMain = [
  {
    title: "Home",
    url: "/admin",
    icon: Home,
  },
  {
    title: "Campaigns",
    url: "/admin/campaigns",
    icon: Workflow,
  },
  {
    title: "Organizations",
    icon: Building2,
    items: [
      { title: "Brands", url: "/admin/brands" },
      { title: "Creators", url: "/admin/creators" },
    ],
  },

  {
    title: "Finances",
    icon: BanknoteArrowDown,
    items: [
      { title: "Invoices", url: "/admin/invoices" },
      { title: "Payouts", url: "/admin/payouts" },
    ],
  },

  {
    title: "Settings",
    url: "/admin/settings",
    icon: Settings,
  },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between">
        <Link href="/admin" className="w-fit flex items-center gap-2">
          <Brand className="w-32 h-auto hover:brightness-110 transition-all duration-200" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <div className="px-4 pt-3 -mb-2 group-data-[collapsible=icon]:hidden">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
            Admin panel
          </p>
        </div>
        <Suspense fallback={null}>
          <NavMain items={navMain} />
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
