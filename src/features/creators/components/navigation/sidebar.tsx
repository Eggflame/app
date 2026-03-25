"use client";

import {
  BanknoteArrowDown,
  LayoutDashboard,
  Milestone,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";
import { Suspense, useMemo } from "react";
import Brand from "@/components/shared/navigation/brand";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useBreadcrumbOverrides } from "./breadcrumb-context";
import { NavMain } from "./nav-main";

const baseNavMain = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Campaigns",
    url: "/dashboard/campaigns",
    icon: Workflow,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Deliverables",
    url: "/dashboard/deliverables",
    icon: Milestone,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Payouts",
    url: "/dashboard/payouts",
    icon: BanknoteArrowDown,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Members",
    url: "/dashboard/members",
    icon: Users,
    items: [] as { title: string; url: string }[],
  },
];

export function CreatorSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  // Inject active entity as a sub-item when on a detail page
  const navMain = useMemo(() => {
    return baseNavMain.map((item) => {
      // Don't inject sub-items for Dashboard
      if (item.url === "/dashboard") return item;

      // Check if current path is a detail page under this nav group
      const isDetailRoute =
        pathname.startsWith(`${item.url}/`) && pathname !== item.url;

      if (!isDetailRoute) return item;

      // Extract the ID from the path
      const segments = pathname.split("/");
      const id = segments[3]; // e.g., /admin/brands/{id}
      if (!id) return item;

      const entityName = overrides[id];
      if (!entityName) return item;

      return {
        ...item,
        items: [{ title: entityName, url: pathname }],
      };
    });
  }, [pathname, overrides]);

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border">
        <Link href="/dashboard" className="w-fit">
          <Brand className="p-2 group-data-[collapsible=icon]:hidden hover:brightness-110 transition-all duration-200" />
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
