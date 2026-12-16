import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CampaignsPage from "@/app/admin/campaigns/(list)/page";
import { getCampaignsForAdminTable } from "@/features/campaigns/db";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  type RenderedState,
  renderState,
  renderStates,
  visibleText,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

const url = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock("next/navigation", async () => ({
  ...(await import("@/test/next-navigation-stub")),
  useSearchParams: () => url.params,
}));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/features/campaigns/db", async (original) => ({
  ...(await original<typeof import("@/features/campaigns/db")>()),
  getCampaignsForAdminTable: vi.fn(),
}));

type Row = Awaited<ReturnType<typeof getCampaignsForAdminTable>>[number];

const itemKinds = [
  "pending",
  "approved",
  "released",
  "sbiFailed",
  "reversed",
] as const;
type ItemKind = (typeof itemKinds)[number];

type Facts = {
  status: "draft" | "active" | "completed" | "cancelled";
  archived: boolean;
  invoice: "none" | "draft" | "open" | "paid" | "refunded" | "void";
  items: ItemKind[];
};

const released = (k: ItemKind) =>
  k === "released" || k === "sbiFailed" || k === "reversed";

function reachable(f: Facts): boolean {
  const anyReleased = f.items.some(released);
  if (f.status === "draft")
    return !f.archived && f.invoice === "draft" && !anyReleased;
  if (f.status === "completed")
    return (
      (f.invoice === "paid" || f.invoice === "refunded") &&
      f.items.every((k) => k === "released" || k === "sbiFailed")
    );
  if (f.status === "cancelled") return f.invoice === "void" && !anyReleased;
  if (f.invoice === "draft") return !anyReleased;
  if (f.invoice === "void" || f.invoice === "none")
    return anyReleased || f.invoice === "none";
  if (f.invoice === "open" && anyReleased) return true;
  return true;
}

function allFacts(): Facts[] {
  const sets: ItemKind[][] = [];
  for (const a of itemKinds) {
    sets.push([a]);
    for (const b of itemKinds) if (b >= a) sets.push([a, b]);
  }
  const out: Facts[] = [];
  for (const status of ["draft", "active", "completed", "cancelled"] as const)
    for (const archived of [false, true])
      for (const invoice of [
        "none",
        "draft",
        "open",
        "paid",
        "refunded",
        "void",
      ] as const)
        for (const items of sets) {
          const f = { status, archived, invoice, items };
          if (reachable(f)) out.push(f);
        }
  return out;
}

const day = new Date("2026-11-02T10:00:00Z");
const id = (n: number, prefix: string) =>
  `${prefix}${String(n).padStart(22, "0")}`;

const label = (f: Facts) =>
  `${f.status}${f.archived ? "+arch" : ""} inv:${f.invoice} [${f.items.join(",")}]`;

function campaign(f: Facts, n: number): Row {
  return {
    id: id(n, "6c"),
    name: rowName(f, n - 1),
    status: f.status,
    currency: "eur",
    platformFeeAmount: 40_000,
    createdAt: day,
    updatedAt: day,
    archivedAt: f.archived ? day : null,
    brandId: id(1, "6e"),
    brand: { organization: { name: "Northwind Labs" } },
    lineItems: f.items.map((k, i) => ({
      amount: 120_000,
      updatedAt: day,
      creator: {
        id: id(i + 1, "6a"),
        organization: { name: `Creator ${i + 1}`, logo: null },
        channels: [],
      },
      deliverable: {
        status: k === "pending" ? "pending" : "approved",
        updatedAt: day,
      },
      payouts:
        f.status === "draft"
          ? []
          : [
              {
                stripeTransferId: released(k) ? `tr_fake_${n}_${i}` : null,
                stripeTransferAmount: released(k) ? 120_000 : null,
                transferAmountReversed: k === "reversed" ? 120_000 : null,
                selfBillingStatus:
                  k === "sbiFailed"
                    ? "failed"
                    : released(k)
                      ? "issued"
                      : "pending",
                updatedAt: day,
              },
            ],
    })),
    invoices:
      f.invoice === "none"
        ? []
        : [
            {
              stripeInvoiceStatus:
                f.invoice === "refunded" ? "paid" : f.invoice,
              fundsAvailableAt: null,
              amountRefunded: f.invoice === "refunded" ? 50_000 : 0,
              amountCredited: 0,
              updatedAt: day,
            },
          ],
  };
}

function rowText(html: string, name: string): string {
  const rows = html.split("<tr").filter((r) => r.includes(name));
  return rows.length ? visibleText(`<tr${rows[0]}`) : "";
}

const rowName = (f: Facts, i: number) => `C${i + 1} ${label(f)}`;

async function renderList(facts: Facts[]) {
  const archived = facts.some((f) => f.archived);
  url.params = new URLSearchParams(archived ? "status=archived" : "");
  resolve(
    getCampaignsForAdminTable,
    facts.map((f, i) => campaign(f, i + 1)),
  );
  return renderState(
    `${archived ? "archived " : ""}${facts.length} rows from ${facts[0] ? label(facts[0]) : "none"}`,
    facts,
    await CampaignsPage(),
    { searchParams: url.params.toString() },
  );
}

function chunks(): Facts[][] {
  const lists: Facts[][] = [[]];
  for (const archived of [false, true]) {
    const facts = allFacts().filter((f) => f.archived === archived);
    for (let i = 0; i < facts.length; i += 10)
      lists.push(facts.slice(i, i + 10));
  }
  return lists;
}

const rows = (list: RenderedState<Facts[]>) =>
  list.facts.map((f, i) => ({ f, text: rowText(list.html, rowName(f, i)) }));

let lists: RenderedState<Facts[]>[] = [];

describe("admin campaigns list over every reachable campaign", () => {
  beforeAll(async () => {
    lists = await renderStates(chunks(), renderList);
  });
  afterAll(() => shootStates("admin-campaigns-list", lists));

  it("shows every campaign, and asks a draft, cancelled or archived one for no release or approval", () => {
    expect(
      checkStates(lists, {
        refusals: [],
        rules: [
          (list) =>
            rows(list).some(({ text }) => !text)
              ? "a campaign has no row"
              : null,
          (list) => {
            const wrong = rows(list).filter(
              ({ f, text }) =>
                (f.status === "draft" ||
                  f.status === "cancelled" ||
                  f.archived) &&
                /Release|Approve/.test(text),
            );
            return wrong.length
              ? `waits on a release or approval: ${wrong.map(({ f }) => label(f)).join("; ")}`
              : null;
          },
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1111: asks an archived campaign for no invoice fix it cannot make", () => {
    const asks = lists.flatMap((list) =>
      rows(list).filter(
        ({ f, text }) => f.archived && text.includes("Fix invoice"),
      ),
    );
    expect(asks.map(({ f }) => label(f))).toEqual([]);
  });
});
