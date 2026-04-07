"use client";

import {
  BanknoteArrowDown,
  Building2,
  Home,
  Plus,
  Settings,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Suspense } from "react";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import Brand from "@/components/shared/navigation/brand";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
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
  {
    title: "Settings",
    url: "/admin/settings",
    icon: Settings,
  },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { openModal } = useEntityModal();

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between">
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
        <SidebarGroup>
          <SidebarMenuItem>
            <DropdownMenu>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
              >
                <DropdownMenuTrigger>
                  <Plus className="size-3.5" />
                  <span>Create new</span>
                </DropdownMenuTrigger>
              </Button>
              <DropdownMenuContent align="start" side="right" className="w-48">
                <DropdownMenuItem onClick={() => openModal("brand")}>
                  New Brand
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openModal("creator")}>
                  New Creator
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openModal("campaign")}>
                  New Campaign
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openModal("invoice")}>
                  New Invoice
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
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
