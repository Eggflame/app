"use client";

import {
  Building2,
  FileText,
  Home,
  Users,
  Wallpaper,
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
    items: [],
  },
  {
    title: "Brands",
    url: "/admin/brands",
    icon: Building2,
    items: [],
  },
  {
    title: "Creators",
    url: "/admin/creators",
    icon: Wallpaper,
    items: [],
  },
  {
    title: "Users",
    url: "/admin/users",
    icon: Users,
    items: [],
  },
  {
    title: "Campaigns",
    url: "/admin/campaigns",
    icon: Workflow,
    items: [],
  },
  {
    title: "Invoices",
    url: "/admin/invoices",
    icon: FileText,
    items: [],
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
