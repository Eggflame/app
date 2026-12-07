import { FileText, HandCoins, Home } from "lucide-react";
import * as React from "react";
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
  SidebarGroupLabel: (props: React.ComponentProps<"div">) => (
    <div data-label {...props} />
  ),
  SidebarMenu: (props: React.ComponentProps<"ul">) => <ul {...props} />,
  SidebarMenuItem: ({ children }: { children: React.ReactNode }) => (
    <li>{children}</li>
  ),
  SidebarMenuButton: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

import { NavMain } from "./nav-main";

interface LinkProps {
  href?: string;
  onClick?: () => void;
  children?: React.ReactNode;
}

function collect<P extends { children?: React.ReactNode }>(
  node: React.ReactNode,
  matches: (element: React.ReactElement<P>) => boolean,
): React.ReactElement<P>[] {
  if (!node) return [];
  if (Array.isArray(node))
    return node.flatMap((child) => collect(child, matches));
  if (!isValidElement<P>(node)) return [];
  const resolved =
    typeof node.type === "function" && node.type !== React.Fragment
      ? (node.type as (props: P) => React.ReactNode)(node.props)
      : null;
  if (resolved) return collect(resolved, matches);
  return [
    ...(matches(node) ? [node] : []),
    ...collect(node.props.children, matches),
  ];
}

const collectLinks = (node: React.ReactNode): LinkProps[] =>
  collect<LinkProps>(node, (el) => typeof el.props.href === "string").map(
    (el) => el.props,
  );

describe("NavMain", () => {
  beforeEach(() => {
    setOpenMobile.mockReset();
  });

  it("closes the mobile sidebar when a nav link is clicked", () => {
    const tree = NavMain({
      groups: [
        { items: [{ title: "Home", url: "/creator", icon: Home }] },
        {
          title: "Money",
          items: [
            { title: "Invoices", url: "/admin/invoices", icon: FileText },
            { title: "Payouts", url: "/admin/payouts", icon: HandCoins },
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

  it("renders a titled group as a list named by its title", () => {
    const tree = NavMain({
      groups: [
        { items: [{ title: "Home", url: "/admin", icon: Home }] },
        {
          title: "Money",
          items: [
            { title: "Invoices", url: "/admin/invoices", icon: FileText },
            { title: "Payouts", url: "/admin/payouts", icon: HandCoins },
          ],
        },
      ],
    });

    type ListProps = React.ComponentProps<"ul">;
    const lists = collect<ListProps>(tree, (el) => el.type === "ul");
    expect(
      lists.map((list) => [
        list.props["aria-label"],
        collectLinks(list).map((link) => link.href),
      ]),
    ).toEqual([
      [undefined, ["/admin"]],
      ["Money", ["/admin/invoices", "/admin/payouts"]],
    ]);

    type LabelProps = React.ComponentProps<"div"> & { "data-label"?: boolean };
    const titles = collect<LabelProps>(tree, (el) => !!el.props["data-label"]);
    expect(titles.map((title) => title.props.children)).toEqual(["Money"]);
    for (const title of titles) {
      expect(title.type).toBe("div");
      expect(title.props.tabIndex).toBeUndefined();
      expect(title.props["aria-hidden"]).toBe(true);
      expect(collectLinks(title)).toEqual([]);
    }
  });
});
