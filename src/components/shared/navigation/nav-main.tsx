"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export interface NavGroup {
  title?: string;
  items: { title: string; url: string; icon: LucideIcon }[];
}

export function NavMain({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  function checkIsActive(url: string) {
    if (url === "/admin" || url === "/creator") return pathname === url;
    return pathname.startsWith(url);
  }

  return (
    <nav aria-label="Main" className="flex flex-col gap-2">
      {groups.map((group) => (
        <SidebarGroup key={group.title ?? ""}>
          {group.title && (
            <SidebarGroupLabel aria-hidden>{group.title}</SidebarGroupLabel>
          )}
          <SidebarMenu aria-label={group.title}>
            {group.items.map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  tooltip={item.title}
                  isActive={checkIsActive(item.url)}
                  asChild
                >
                  <Link
                    href={item.url}
                    onClick={() => setOpenMobile(false)}
                    aria-current={checkIsActive(item.url) ? "page" : undefined}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  );
}
