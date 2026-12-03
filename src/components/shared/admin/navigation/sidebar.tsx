"use client";

import {
  Building2,
  FileText,
  HandCoins,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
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
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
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
  {
    items: [{ title: "Settings", url: "/admin/settings", icon: Settings }],
  },
];

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  notifications: ReactNode;
};

export function AppSidebar({ notifications, ...props }: AppSidebarProps) {
  const { isMobile, toggleSidebar } = useSidebar();

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 px-4 py-2 flex flex-row items-center justify-between group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
        <Link
          href="/admin"
          aria-label="Eggflame admin"
          className="w-fit group-data-[collapsible=icon]:hidden"
        >
          <AdminBrand />
        </Link>
        {!isMobile && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Collapse sidebar"
            onClick={toggleSidebar}
            className="group-data-[collapsible=icon]:hidden"
          >
            <PanelLeftClose />
          </Button>
        )}
        <button
          type="button"
          aria-label="Expand sidebar"
          onClick={toggleSidebar}
          className="group/expand hidden size-8 items-center justify-center rounded-md outline-hidden ring-sidebar-ring hover:bg-sidebar-accent focus-visible:ring-2 group-data-[collapsible=icon]:flex"
        >
          <LogoMark className="h-6 w-auto group-hover/expand:hidden group-focus-visible/expand:hidden" />
          <PanelLeftOpen className="hidden size-4 group-hover/expand:block group-focus-visible/expand:block" />
        </button>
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
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
