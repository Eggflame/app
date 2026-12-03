"use client";

import {
  Building2,
  FileText,
  HandCoins,
  Home,
  Settings,
  Users,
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

const navGroups = [
  {
    items: [
      { title: "Home", url: "/admin", icon: Home },
      { title: "Campaigns", url: "/admin/campaigns", icon: Workflow },
    ],
  },
  {
    label: "Organizations",
    items: [
      { title: "Brands", url: "/admin/brands", icon: Building2 },
      { title: "Creators", url: "/admin/creators", icon: Users },
    ],
  },
  {
    label: "Finances",
    items: [
      { title: "Invoices", url: "/admin/invoices", icon: FileText },
      { title: "Payouts", url: "/admin/payouts", icon: HandCoins },
    ],
  },
];

const secondaryNav = [
  { title: "Settings", url: "/admin/settings", icon: Settings },
];

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  notifications: ReactNode;
};

export function AppSidebar({ notifications, ...props }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 justify-center px-4 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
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
          <SidebarMenu className="flex-row items-center gap-1 group-data-[collapsible=icon]:flex-col">
            <SidebarMenuItem className="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none">
              <CommandSearch />
            </SidebarMenuItem>
            <SidebarMenuItem className="shrink-0">
              {notifications}
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <Suspense fallback={null}>
          {navGroups.map((group) => (
            <NavMain
              key={group.items[0].url}
              label={group.label}
              items={group.items}
            />
          ))}
          <NavMain items={secondaryNav} className="mt-auto" />
        </Suspense>
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
