import { Home } from "lucide-react";
import type * as React from "react";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
  SidebarGroupLabel: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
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

  it("closes the mobile sidebar when a nav link is clicked", () => {
    const tree = NavMain({
      items: [
        { title: "Home", url: "/creator", icon: Home },
        { title: "Payouts", url: "/creator/payouts", icon: Home },
      ],
    });

    const links = collectLinks(tree);
    expect(links.map((link) => link.href)).toEqual([
      "/creator",
      "/creator/payouts",
    ]);

    for (const link of links) {
      link.onClick?.();
    }

    expect(setOpenMobile).toHaveBeenCalledTimes(2);
    expect(setOpenMobile).toHaveBeenNthCalledWith(1, false);
    expect(setOpenMobile).toHaveBeenNthCalledWith(2, false);
  });

  it("marks only the link for the current page with aria-current", () => {
    const tree = NavMain({
      items: [
        { title: "Home", url: "/creator", icon: Home },
        { title: "Campaigns", url: "/creator/campaigns", icon: Home },
        { title: "Payouts", url: "/creator/payouts", icon: Home },
      ],
    });

    const current = collectLinks(tree)
      .filter((link) => link["aria-current"] === "page")
      .map((link) => link.href);
    expect(current).toEqual(["/creator/campaigns"]);
  });

  it("renders the group label above its links", () => {
    const tree = renderToStaticMarkup(
      NavMain({
        label: "Finances",
        items: [{ title: "Payouts", url: "/creator/payouts", icon: Home }],
      }),
    );

    expect(tree).toContain("<h2>Finances</h2>");
    expect(tree.indexOf("Finances")).toBeLessThan(tree.indexOf("Payouts"));
  });
});
