"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Icon } from "@/components/icons";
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
  items: { title: string; url: string; icon: Icon }[];
}

export function NavMain({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  function checkIsActive(url: string) {
    if (url === "/admin" || url === "/creator") return pathname === url;
    return pathname.startsWith(url);
  }

  return (
    <nav aria-label="Main">
      {groups.map((group) => (
        <SidebarGroup key={group.title ?? group.items[0]?.url}>
          {group.title && (
            <SidebarGroupLabel aria-hidden>{group.title}</SidebarGroupLabel>
          )}
          <SidebarMenu aria-label={group.title}>
            {group.items.map((item) => {
              const active = checkIsActive(item.url);
              return (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    tooltip={item.title}
                    isActive={active}
                    asChild
                  >
                    <Link
                      href={item.url}
                      onClick={() => setOpenMobile(false)}
                      aria-current={active ? "page" : undefined}
                    >
                      <item.icon weight={active ? "fill" : "regular"} />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  );
}
