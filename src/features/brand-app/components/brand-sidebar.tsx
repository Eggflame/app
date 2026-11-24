"use client";

import { Home, Megaphone, ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Brand from "@/components/shared/navigation/brand";
import { NavUser } from "@/components/shared/navigation/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@/components/ui/sidebar";

export interface BrandNavCampaign {
  id: string;
  name: string;
}

interface BrandSidebarProps {
  activeCampaigns: BrandNavCampaign[];
  unpaidInvoiceCount: number;
}

export function BrandSidebar({
  activeCampaigns,
  unpaidInvoiceCount,
}: BrandSidebarProps) {
  const pathname = usePathname();

  const isHome = pathname === "/brand";
  const isCampaignsIndex = pathname === "/brand/campaigns";
  const isInvoices = pathname.startsWith("/brand/invoices");
  const isSettings = pathname.startsWith("/brand/settings");

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between">
        <Link href="/brand" className="w-fit flex items-center gap-2">
          <Brand className="w-32 h-auto hover:brightness-110 transition-all duration-200" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="Home" isActive={isHome} asChild>
                <Link href="/brand">
                  <Home />
                  <span>Home</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Campaigns"
                isActive={isCampaignsIndex}
                asChild
              >
                <Link href="/brand/campaigns">
                  <Megaphone />
                  <span>Campaigns</span>
                </Link>
              </SidebarMenuButton>
              {activeCampaigns.length > 0 && (
                <SidebarMenuSub>
                  {activeCampaigns.map((campaign) => {
                    const href = `/brand/campaigns/${campaign.id}`;
                    const active = pathname === href;
                    return (
                      <SidebarMenuSubItem key={campaign.id}>
                        <SidebarMenuSubButton
                          asChild
                          isActive={active}
                          className="data-[active=true]:before:bg-primary relative before:absolute before:left-[-9px] before:top-1/2 before:h-4 before:w-[2px] before:-translate-y-1/2 before:rounded-r-full before:bg-transparent before:transition-colors"
                        >
                          <Link href={href}>
                            <span className="truncate">{campaign.name}</span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    );
                  })}
                </SidebarMenuSub>
              )}
            </SidebarMenuItem>

            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Invoices"
                isActive={isInvoices}
                asChild
              >
                <Link href="/brand/invoices">
                  <ReceiptText />
                  <span>Invoices</span>
                  {unpaidInvoiceCount > 0 && (
                    <span
                      aria-label={`${unpaidInvoiceCount} unpaid`}
                      className="ml-auto inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-[11px] font-semibold tabular-nums text-primary-foreground"
                    >
                      {unpaidInvoiceCount}
                    </span>
                  )}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Settings"
                isActive={isSettings}
                asChild
              >
                <Link href="/brand/settings">
                  <Settings />
                  <span>Settings</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
