"use client";

import {
  Building2,
  LayoutDashboard,
  Search,
  Settings2,
  Users,
  Wallpaper,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";
import { Suspense, useMemo } from "react";
import Brand from "@/components/navigation/brand";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useBreadcrumbOverrides } from "./breadcrumb-context";
import { NavMain } from "./nav-main";
import { NavSecondary } from "./nav-secondary";
import { NavUser } from "./nav-user";

const baseNavMain = [
  {
    title: "Dashboard",
    url: "/admin",
    icon: LayoutDashboard,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Brands",
    url: "/admin/brands",
    icon: Building2,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Creators",
    url: "/admin/creators",
    icon: Wallpaper,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Campaigns",
    url: "/admin/campaigns",
    icon: Workflow,
    items: [] as { title: string; url: string }[],
  },
  {
    title: "Users",
    url: "/admin/users",
    icon: Users,
    items: [] as { title: string; url: string }[],
  },
];

const navSecondary = [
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
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  // Inject active entity as a sub-item when on a detail page
  const navMain = useMemo(() => {
    return baseNavMain.map((item) => {
      // Don't inject sub-items for Dashboard
      if (item.url === "/admin") return item;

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
      <SidebarHeader className="h-16 border-b border-sidebar-border">
        <Link href="/admin">
          <Brand className="p-2 w-40" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <Suspense fallback={null}>
          <NavMain items={navMain} />
        </Suspense>
        <NavSecondary items={navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
