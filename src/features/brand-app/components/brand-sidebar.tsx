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
  useSidebar,
} from "@/components/ui/sidebar";
import { BrandThemeSwitch } from "./brand-theme-switch";

const NAV_ACTIVE =
  "data-[active=true]:bg-foreground/[0.07] dark:data-[active=true]:bg-foreground/[0.08] data-[active=true]:text-foreground data-[active=true]:font-semibold data-[active=true]:before:hidden";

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
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);

  const isHome = pathname === "/brand";
  const isCampaignsIndex = pathname === "/brand/campaigns";
  const isInvoices = pathname.startsWith("/brand/invoices");
  const isSettings = pathname.startsWith("/brand/settings");

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 border-b border-sidebar-border px-4 py-2 flex flex-row items-center justify-between">
        <Link
          href="/brand"
          onClick={closeMobile}
          className="w-fit flex items-center gap-2"
        >
          <Brand className="w-32 h-auto hover:brightness-110 transition-all duration-200" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Home"
                isActive={isHome}
                className={NAV_ACTIVE}
                asChild
              >
                <Link href="/brand" onClick={closeMobile}>
                  <Home />
                  <span>Home</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Campaigns"
                isActive={isCampaignsIndex}
                className={NAV_ACTIVE}
                asChild
              >
                <Link href="/brand/campaigns" onClick={closeMobile}>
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
                          className={NAV_ACTIVE}
                        >
                          <Link href={href} onClick={closeMobile}>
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
                className={NAV_ACTIVE}
                asChild
              >
                <Link href="/brand/invoices" onClick={closeMobile}>
                  <ReceiptText />
                  <span>Invoices</span>
                  {unpaidInvoiceCount > 0 && (
                    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground/[0.08] px-1.5 text-xs font-semibold tabular-nums text-foreground">
                      {unpaidInvoiceCount}
                      <span className="sr-only"> unpaid</span>
                    </span>
                  )}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Settings"
                isActive={isSettings}
                className={NAV_ACTIVE}
                asChild
              >
                <Link href="/brand/settings" onClick={closeMobile}>
                  <Settings />
                  <span>Settings</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <NavUser>
          <BrandThemeSwitch />
        </NavUser>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
