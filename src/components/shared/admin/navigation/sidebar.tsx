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
import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import LogoMark from "@/components/shared/brand/logo_without_text.svg";
import Brand from "@/components/shared/navigation/brand";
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
  {
    items: [{ title: "Settings", url: "/admin/settings", icon: Settings }],
  },
];

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  notifications: ReactNode;
};

export function AppSidebar({ notifications, ...props }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 px-4 py-2 flex flex-row items-center justify-between group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
        <Link
          href="/admin"
          aria-label="Eggflame home"
          className="w-fit flex items-center gap-2"
        >
          <Brand className="w-32 h-auto hover:brightness-110 transition-all duration-200" />
          <LogoMark className="hidden h-7 w-auto group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <div className="px-4 pt-3 -mb-2 group-data-[collapsible=icon]:hidden">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">
            Admin panel
          </p>
        </div>
        <SidebarGroup className="pb-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <CommandSearch />
            </SidebarMenuItem>
            <SidebarMenuItem>{notifications}</SidebarMenuItem>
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
