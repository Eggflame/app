import type * as React from "react";
import { isValidElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setOpenMobile = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/brand/campaigns",
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    ...props
  }: React.ComponentProps<"a"> & { href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("@/components/shared/navigation/brand", () => ({
  default: () => <span>Eggflame</span>,
}));

vi.mock("@/components/shared/navigation/nav-user", () => ({
  NavUser: () => <div />,
}));

vi.mock("./brand-theme-switch", () => ({
  BrandThemeSwitch: () => <div />,
}));

vi.mock("@/components/ui/sidebar", () => ({
  useSidebar: () => ({ setOpenMobile }),
  Sidebar: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarFooter: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarGroup: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarMenu: ({ children }: { children: React.ReactNode }) => (
    <ul>{children}</ul>
  ),
  SidebarMenuItem: ({ children }: { children: React.ReactNode }) => (
    <li>{children}</li>
  ),
  SidebarMenuButton: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarMenuSub: ({ children }: { children: React.ReactNode }) => (
    <ul>{children}</ul>
  ),
  SidebarMenuSubItem: ({ children }: { children: React.ReactNode }) => (
    <li>{children}</li>
  ),
  SidebarMenuSubButton: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

import {
  CampaignsIcon,
  HomeIcon,
  InvoicesIcon,
  SettingsIcon,
} from "@/components/icons";
import { adminNavGroups } from "@/components/shared/admin/navigation/nav-groups";
import { creatorNavItems } from "@/features/creator-app/components/creator-sidebar";
import { BrandSidebar } from "./brand-sidebar";

interface LinkProps {
  href?: string;
  onClick?: () => void;
  children?: React.ReactNode;
}

interface IconElement {
  type: unknown;
  weight?: string;
}

function brandNavIcons(): Record<string, IconElement> {
  const tree = BrandSidebar({ activeCampaigns: [], unpaidInvoiceCount: 0 });
  const icons: Record<string, IconElement> = {};
  for (const link of collectLinks(tree)) {
    const children = Array.isArray(link.children) ? link.children : [];
    const icon = children.find(
      (child) =>
        isValidElement<{ weight?: string }>(child) && "weight" in child.props,
    );
    if (link.href && isValidElement<{ weight?: string }>(icon)) {
      icons[link.href] = { type: icon.type, weight: icon.props.weight };
    }
  }
  return icons;
}

function collectLinks(node: React.ReactNode): LinkProps[] {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(collectLinks);
  if (!isValidElement<LinkProps>(node)) return [];

  const found: LinkProps[] = [];
  if (typeof node.props.href === "string") {
    found.push(node.props);
  }
  if (node.props.children) {
    found.push(...collectLinks(node.props.children));
  }
  return found;
}

describe("BrandSidebar", () => {
  beforeEach(() => {
    setOpenMobile.mockReset();
  });

  it("closes the mobile sidebar when any nav link or campaign sub-item is clicked", () => {
    const tree = BrandSidebar({
      activeCampaigns: [
        { id: "cmp_1", name: "Vectorbase 2.0 launch" },
        { id: "cmp_2", name: "Agents SDK tutorial series" },
      ],
      unpaidInvoiceCount: 1,
    });

    const links = collectLinks(tree);
    expect(links.map((link) => link.href)).toEqual([
      "/brand",
      "/brand",
      "/brand/campaigns",
      "/brand/campaigns/cmp_1",
      "/brand/campaigns/cmp_2",
      "/brand/invoices",
      "/brand/settings",
    ]);

    for (const link of links) {
      expect(link.onClick).toBeTypeOf("function");
      link.onClick?.();
    }

    expect(setOpenMobile).toHaveBeenCalledTimes(7);
    for (let i = 1; i <= 7; i++) {
      expect(setOpenMobile).toHaveBeenNthCalledWith(i, false);
    }
  });

  it("fills the icon of the active item and leaves the others regular", () => {
    expect(brandNavIcons()).toEqual({
      "/brand": { type: HomeIcon, weight: "regular" },
      "/brand/campaigns": { type: CampaignsIcon, weight: "fill" },
      "/brand/invoices": { type: InvoicesIcon, weight: "regular" },
      "/brand/settings": { type: SettingsIcon, weight: "regular" },
    });
  });

  it("uses the same icon as admin and creator for a shared nav item", () => {
    const admin = Object.fromEntries(
      adminNavGroups.flatMap((group) =>
        group.items.map((item) => [item.title, item.icon]),
      ),
    );
    const creator = Object.fromEntries(
      creatorNavItems.map((item) => [item.title, item.icon]),
    );
    const brand = brandNavIcons();

    expect(creator.Home).toBe(admin.Home);
    expect(brand["/brand"].type).toBe(admin.Home);
    expect(creator.Campaigns).toBe(admin.Campaigns);
    expect(brand["/brand/campaigns"].type).toBe(admin.Campaigns);
    expect(brand["/brand/invoices"].type).toBe(admin.Invoices);
    expect(creator.Payouts).toBe(admin.Payouts);
    expect(brand["/brand/settings"].type).toBe(creator.Settings);
  });
});
