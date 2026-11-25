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
  SidebarRail: () => null,
}));

import { BrandSidebar } from "./brand-sidebar";

interface LinkProps {
  href?: string;
  onClick?: () => void;
  children?: React.ReactNode;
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
});
