"use client";

import {
  Building2,
  LayoutDashboard,
  Search,
  Settings2,
  Workflow,
} from "lucide-react";
import type * as React from "react";
import { Suspense } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import { Brand } from "./brand";
import { NavMain } from "./nav-main";
import { NavSecondary } from "./nav-secondary";
import { NavUser } from "./nav-user";

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/admin",
      icon: LayoutDashboard,
      items: [],
    },
    {
      title: "Organizations",
      url: "/admin/organizations",
      icon: Building2,
      items: [
        {
          title: "Brands",
          url: "/admin/organizations?type=brand",
        },
        {
          title: "Creators",
          url: "/admin/organizations?type=creator",
        },
      ],
    },

    {
      title: "Campaigns",
      url: "/admin/campaigns",
      icon: Workflow,
      items: [
        {
          title: "All",
          url: "/admin/campaigns?type=all",
        },
        {
          title: "Draft",
          url: "/admin/campaigns?type=draft",
        },
        {
          title: "Active",
          url: "/admin/campaigns?type=active",
        },
        {
          title: "Completed",
          url: "/admin/campaigns?type=completed",
        },
      ],
    },
  ],
  navSecondary: [
    {
      title: "Settings",
      url: "/admin/settings",
      icon: Settings2,
    },
    {
      title: "Search",
      url: "/admin/search",
      icon: Search,
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <Brand />
      </SidebarHeader>
      <SidebarContent>
        <Suspense fallback={null}>
          <NavMain items={data.navMain} />
        </Suspense>
        <NavSecondary items={data.navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
