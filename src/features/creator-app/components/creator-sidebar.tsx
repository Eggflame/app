"use client";

import { HandCoins, Home, Settings, Workflow } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import Brand from "@/components/shared/navigation/brand";
import { NavMain } from "@/components/shared/navigation/nav-main";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

const navMain = [
  { title: "Home", url: "/creator", icon: Home },
  { title: "Campaigns", url: "/creator/campaigns", icon: Workflow },
  { title: "Payouts", url: "/creator/payouts", icon: HandCoins },
  { title: "Settings", url: "/creator/settings", icon: Settings },
];

export function CreatorSidebar() {
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between">
        <Link
          href="/creator"
          onClick={() => setOpenMobile(false)}
          className="w-fit flex items-center gap-2"
        >
          <Brand className="w-32 h-auto hover:brightness-110 transition-all duration-200" />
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
