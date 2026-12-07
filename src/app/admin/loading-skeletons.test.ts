import { existsSync, globSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createPeopleColumns } from "@/features/admins/components/people-columns";
import { brandColumns } from "@/features/brands/components/admin/brands-data-table";
import { createDeliverableColumns } from "@/features/campaigns/components/admin/campaign-settlement/deliverables-columns";
import { makeSettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/fixtures";
import { createPayoutColumns } from "@/features/campaigns/components/admin/campaign-settlement/payouts-columns";
import { createColumns as createCampaignSubColumns } from "@/features/campaigns/components/admin/campaigns-sub-columns";
import { columns as campaignColumns } from "@/features/campaigns/components/admin/columns";
import { creatorColumns } from "@/features/creators/components/admin/creators-data-table";
import { columns as invoiceColumns } from "@/features/invoices/components/admin/columns";
import { columns as notificationColumns } from "@/features/notifications/components/admin/columns";
import { columns as payoutColumns } from "@/features/payouts/components/admin/columns";
import { createMembersColumns } from "@/features/platform/components/members-columns";
import { getFixedTableMinWidth } from "@/lib/data-table";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");

const search = vi.hoisted(() => ({ tab: "" }));
const tabNames = vi.hoisted(() => [] as string[]);
vi.mock(import("@/components/shared/tabs-skeleton"), async (original) => {
  const { TabsSkeleton } = await original();
  return {
    TabsSkeleton: (props: Parameters<typeof TabsSkeleton>[0]) => {
      tabNames.push(...Object.keys(props.tabs));
      return createElement(TabsSkeleton, props);
    },
  };
});

vi.mock(import("next/navigation"), async (original) => ({
  ...(await original()),
  useSearchParams: () =>
    new URLSearchParams(search) as ReturnType<
      typeof import("next/navigation").useSearchParams
    >,
}));

type Column = {
  id?: string;
  size?: number;
  minSize?: number;
  meta?: { mobileSize?: number; hideOnMobile?: boolean };
};

const settlement = { currency: "eur", selectable: false };
const tables: [
  file: string,
  tab: string,
  columns: Column[],
  hidden?: string,
][] = [
  ["brands/(list)/loading.tsx", "", brandColumns],
  ["creators/(list)/loading.tsx", "", creatorColumns, "payoutMode"],
  ["campaigns/(list)/loading.tsx", "", campaignColumns, "createdAt"],
  ["invoices/(list)/loading.tsx", "", invoiceColumns, "createdAt"],
  ["payouts/(list)/loading.tsx", "", payoutColumns, "releasedAt"],
  ["notifications/loading.tsx", "", notificationColumns],
  ["settings/members/loading.tsx", "", createMembersColumns(() => {})],
  [
    "campaigns/[id]/(overview)/loading.tsx",
    "",
    createDeliverableColumns({
      ...settlement,
      campaignStatus: "active",
      locked: false,
    }),
  ],
  [
    "campaigns/[id]/(overview)/loading.tsx",
    "payouts",
    createPayoutColumns({ ...settlement, releaseLock: null }),
  ],
  ["brands/[id]/loading.tsx", "people", createPeopleColumns("", () => {})],
  ["brands/[id]/loading.tsx", "campaigns", createCampaignSubColumns("Creator")],
  ["creators/[id]/loading.tsx", "people", createPeopleColumns("", () => {})],
  ["creators/[id]/loading.tsx", "campaigns", createCampaignSubColumns("Brand")],
];

async function render(file: string, tab = "") {
  search.tab = tab;
  const { default: Loading } = await import(resolve(file));
  return renderToStaticMarkup(createElement(Loading));
}

const redirectOnly = [
  "src/app/admin/campaigns/[id]/deliverables/page.tsx",
  "src/app/admin/settings/page.tsx",
];
const pages = globSync("src/app/admin/**/page.tsx").filter(
  (page) => !redirectOnly.includes(page),
);
const skeletons = globSync("src/app/admin/**/loading.tsx");

describe("admin loading skeletons", () => {
  it("finds the pages", () => {
    expect(pages).not.toHaveLength(0);
    expect(redirectOnly.filter((page) => !existsSync(page))).toEqual([]);
  });

  it.each(pages)("%s has its own loading.tsx", (page) => {
    expect(existsSync(join(dirname(page), "loading.tsx"))).toBe(true);
  });

  it.each(skeletons)("%s only announces that it is loading", async (file) => {
    const html = await render(file);
    expect(html.match(/role="status"[^>]*>Loading</g)).toHaveLength(1);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toMatch(/aria-controls|role="tab"|Not released yet/);
  });

  it("lists every skeleton tab that draws a table", async () => {
    const listed = tables.map(([file, tab]) => `src/app/admin/${file} ${tab}`);
    for (const file of skeletons) {
      tabNames.length = 0;
      await render(file);
      const [first = "", ...others] = tabNames;
      for (const tab of [first, ...others]) {
        if ((await render(file, tab)).includes("<table")) {
          expect(listed).toContain(`${file} ${tab === first ? "" : tab}`);
        }
      }
    }
  });

  it.each([
    ["campaigns/[id]/(overview)/loading.tsx", "deliverables"],
    ["brands/[id]/loading.tsx", "overview"],
    ["creators/[id]/loading.tsx", "overview"],
  ])("%s falls back to the %s tab", async (file, first) => {
    const expected = await render(`src/app/admin/${file}`, first);
    for (const tab of ["", "bogus", "constructor", "__proto__"]) {
      expect(await render(`src/app/admin/${file}`, tab), tab).toBe(expected);
    }
  });

  it("draws two lines for the payout creator", async () => {
    const [creator] = createPayoutColumns({
      ...settlement,
      releaseLock: null,
    });
    const cell = creator?.cell as (context: object) => {
      props: { secondary?: string };
    };
    expect(
      cell({ row: { original: makeSettlementRow() } }).props.secondary,
    ).toBeTruthy();

    const html = await render(
      "src/app/admin/campaigns/[id]/(overview)/loading.tsx",
      "payouts",
    );
    const creatorCell = html.match(
      /<tbody[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>/,
    )?.[1];
    expect(creatorCell).toContain("text-sm");
    expect(creatorCell).toContain("text-xs");
  });

  it.each(tables)(
    "%s %s draws the columns of its table",
    async (file, tab, columns, hidden) => {
      const html = await render(`src/app/admin/${file}`, tab);
      const shown = columns.filter((column) => column.id !== hidden);
      const widths = (column: Column) =>
        column.size
          ? `--col-w:${column.size}px;--col-w-m:${column.meta?.mobileSize ?? column.size}px`
          : "";

      expect(
        [...html.matchAll(/<th\b[^>]*>/g)].map(([th]) => ({
          widths: th.match(/style="([^"]*)"/)?.[1] ?? "",
          hideOnMobile: th.includes("@max-[40rem]:hidden"),
        })),
      ).toEqual(
        shown.map((column) => ({
          widths: widths(column),
          hideOnMobile: Boolean(column.meta?.hideOnMobile),
        })),
      );
      const sized = shown.filter((column) => column.size);
      expect(html.match(/--table-min-w:(\d+)px/)?.[1]).toBe(
        sized.length ? String(getFixedTableMinWidth(shown)) : undefined,
      );
      expect(html.includes("table-fixed")).toBe(sized.length > 0);
    },
  );
});
