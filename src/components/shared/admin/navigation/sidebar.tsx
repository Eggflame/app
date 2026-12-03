"use client";

import {
  BanknoteArrowDown,
  Building2,
  Home,
  Landmark,
  UserRound,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { type ReactNode, Suspense } from "react";
import Favicon from "@/app/icon.svg";
import { AdminBrand } from "@/components/shared/admin/navigation/admin-brand";
import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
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
];

const accountMenu = [
  { title: "Account", href: "/admin/settings/account", icon: UserRound },
  {
    title: "Legal entity",
    href: "/admin/settings/legal-entity",
    icon: Landmark,
  },
  { title: "Members", href: "/admin/settings/members", icon: Users },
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
          aria-label="Eggflame admin, beta"
          className="w-fit rounded-md outline-hidden ring-sidebar-ring focus-visible:ring-2"
        >
          <AdminBrand className="group-data-[collapsible=icon]:hidden" />
          <Favicon className="hidden h-7 w-auto group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="pb-0">
          <SidebarMenu className="flex-row group-data-[collapsible=icon]:flex-col">
            <SidebarMenuItem className="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none">
              <CommandSearch />
            </SidebarMenuItem>
            <SidebarMenuItem className="shrink-0">
              {notifications}
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <Suspense fallback={null}>
          <NavMain items={navMain} />
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <NavUser>
          {accountMenu.map((item) => (
            <DropdownMenuItem key={item.href} asChild>
              <Link href={item.href}>
                <item.icon />
                {item.title}
              </Link>
            </DropdownMenuItem>
          ))}
        </NavUser>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
