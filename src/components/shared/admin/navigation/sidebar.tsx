"use client";

import {
  BanknoteArrowDown,
  Building2,
  Home,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Suspense } from "react";
import Brand from "@/components/shared/navigation/brand";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import { Badge } from "@/components/ui/badge";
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
    title: "Organizations",
    icon: Building2,
    items: [
      { title: "Brands", url: "/admin/brands" },
      { title: "Creators", url: "/admin/creators" },
    ],
  },

  {
    title: "Users",
    url: "/admin/users",
    icon: Users,
  },
  {
    title: "Campaigns",
    url: "/admin/campaigns",
    icon: Workflow,
  },
  {
    title: "Finances",
    icon: BanknoteArrowDown,
    items: [
      { title: "Invoices", url: "/admin/invoices" },
      { title: "Payouts", url: "/admin/payouts" },
    ],
  },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border">
        <Link href="/admin" className="w-fit flex items-center gap-2">
          <Brand className="p-2 group-data-[collapsible=icon]:hidden hover:brightness-110 transition-all duration-200" />
          <Badge
            variant="warning-outline"
            className="group-data-[collapsible=icon]:hidden"
          >
            Admin
          </Badge>
        </Link>
      </SidebarHeader>
      <SidebarContent>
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
