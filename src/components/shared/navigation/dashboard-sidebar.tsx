"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";
import { Suspense, useMemo } from "react";
import Brand from "@/components/shared/navigation/brand";
import { useBreadcrumbOverrides } from "@/components/shared/navigation/breadcrumb-context";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";

type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  items: { title: string; url: string }[];
};

export function DashboardSidebar({
  navItems,
  homeUrl,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  navItems: NavItem[];
  homeUrl: string;
}) {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  const navMain = useMemo(() => {
    return navItems.map((item) => {
      if (item.url === homeUrl) return item;

      const isDetailRoute =
        pathname.startsWith(`${item.url}/`) && pathname !== item.url;

      if (!isDetailRoute) return item;

      const segments = pathname.split("/");
      const id = segments[3];
      if (!id) return item;

      const entityName = overrides[id];
      if (!entityName) return item;

      return {
        ...item,
        items: [{ title: entityName, url: pathname }],
      };
    });
  }, [navItems, pathname, overrides, homeUrl]);

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 border-b border-sidebar-border">
        <Link href={homeUrl} className="w-fit">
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
