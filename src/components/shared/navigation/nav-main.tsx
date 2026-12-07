"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export function NavMain({
  items,
}: {
  items: { title: string; url: string; icon: LucideIcon }[];
}) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  function checkIsActive(url: string) {
    if (url === "/admin" || url === "/creator") return pathname === url;
    return pathname.startsWith(url);
  }

  return (
    <nav aria-label="Main">
      <SidebarGroup>
        <SidebarMenu>
          {items.map((item) => (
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
    </nav>
  );
}
