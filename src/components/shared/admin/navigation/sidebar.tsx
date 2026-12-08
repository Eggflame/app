"use client";

import Link from "next/link";
import type * as React from "react";
import { type ReactNode, Suspense } from "react";
import Favicon from "@/app/icon.svg";
import { AccountIcon, LegalEntityIcon, MembersIcon } from "@/components/icons";
import { AdminBrand } from "@/components/shared/admin/navigation/admin-brand";
import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import { adminNavGroups } from "@/components/shared/admin/navigation/nav-groups";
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
} from "@/components/ui/sidebar";

const accountMenu = [
  { title: "Account", href: "/admin/settings/account", icon: AccountIcon },
  {
    title: "Legal entity",
    href: "/admin/settings/legal-entity",
    icon: LegalEntityIcon,
  },
  { title: "Members", href: "/admin/settings/members", icon: MembersIcon },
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
          <NavMain groups={adminNavGroups} />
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
    </Sidebar>
  );
}
