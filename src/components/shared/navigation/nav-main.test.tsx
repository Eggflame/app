import type * as React from "react";
import { isValidElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setOpenMobile = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/creator/campaigns",
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    ...props
  }: React.ComponentProps<"a"> & { href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("@/components/ui/sidebar", () => ({
  useSidebar: () => ({ setOpenMobile }),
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

import { NavMain } from "./nav-main";

interface LinkProps {
  href?: string;
  onClick?: () => void;
  "aria-current"?: string;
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

describe("NavMain", () => {
  beforeEach(() => {
    setOpenMobile.mockReset();
  });

  it("closes the mobile sidebar when a top-level or nested nav link is clicked", () => {
    const tree = NavMain({
      items: [
        { title: "Home", url: "/creator" },
        {
          title: "Finances",
          items: [
            { title: "Invoices", url: "/admin/invoices" },
            { title: "Payouts", url: "/admin/payouts" },
          ],
        },
      ],
    });

    const links = collectLinks(tree);
    expect(links.map((link) => link.href)).toEqual([
      "/creator",
      "/admin/invoices",
      "/admin/payouts",
    ]);

    for (const link of links) {
      expect(link.onClick).toBeTypeOf("function");
      link.onClick?.();
    }

    expect(setOpenMobile).toHaveBeenCalledTimes(3);
    expect(setOpenMobile).toHaveBeenNthCalledWith(1, false);
    expect(setOpenMobile).toHaveBeenNthCalledWith(2, false);
    expect(setOpenMobile).toHaveBeenNthCalledWith(3, false);
  });

  it("marks only the link for the current page with aria-current", () => {
    const tree = NavMain({
      items: [
        { title: "Home", url: "/creator" },
        { title: "Campaigns", url: "/creator/campaigns" },
        {
          title: "Finances",
          items: [{ title: "Payouts", url: "/creator/payouts" }],
        },
      ],
    });

    const current = collectLinks(tree)
      .filter((link) => link["aria-current"] === "page")
      .map((link) => link.href);
    expect(current).toEqual(["/creator/campaigns"]);
  });
});
