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
import { type ReactNode, Suspense } from "react";
import { AdminBrand } from "@/components/shared/admin/navigation/admin-brand";
import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import LogoMark from "@/components/shared/brand/logo_without_text.svg";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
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

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  notifications: ReactNode;
};

export function AppSidebar({ notifications, ...props }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
        <Link
          href="/admin"
          aria-label="Eggflame admin, beta"
          className="w-fit rounded-md outline-hidden ring-sidebar-ring focus-visible:ring-2"
        >
          <AdminBrand className="group-data-[collapsible=icon]:hidden" />
          <LogoMark className="hidden h-7 w-auto group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="pb-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <CommandSearch />
            </SidebarMenuItem>
            <SidebarMenuItem>{notifications}</SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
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
