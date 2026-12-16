import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import BrandInvoicesPage from "@/app/brand/invoices/page";
import {
  getBrandBillingSettings,
  getBrandInvoices,
} from "@/features/brand-app/db";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  type RenderedState,
  renderState,
  renderStates,
  visibleText,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({
  requireBrand: async () => ({
    user: { id: "u1", name: "Sofia Lind" },
    brand: { id: "b1", organizationId: "o1", name: "Northwind Labs" },
  }),
}));
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/features/brand-app/db", () => ({
  getBrandInvoices: vi.fn(),
  getBrandBillingSettings: vi.fn(),
}));

type Invoice = Awaited<ReturnType<typeof getBrandInvoices>>[number];
type Settings = Awaited<ReturnType<typeof getBrandBillingSettings>>;

const DAY = 86_400_000;
const today = new Date("2026-12-15T09:00:00Z");
const now = today.getTime();

const kinds = [
  "open-due-later",
  "open-due-today",
  "open-overdue",
  "open-no-due",
  "open-no-url",
  "paid",
  "uncollectible",
] as const;
type Kind = (typeof kinds)[number];

function invoice(kind: Kind, i: number, currency: string): Invoice {
  const status = kind.startsWith("open") ? "open" : kind;
  const due =
    kind === "open-no-due"
      ? null
      : kind === "open-overdue"
        ? new Date(now - 4 * DAY)
        : kind === "open-due-today"
          ? new Date(now)
          : new Date(now + 20 * DAY);
  return {
    id: `inv_${i}`,
    currency,
    stripeInvoiceNumber: `EGG-00${i}`,
    stripeInvoiceStatus: status,
    stripeInvoiceAmountDue: 160_000 + i * 100,
    stripeInvoiceDueDate: due,
    stripeInvoiceFinalizedAt: new Date(now - 30 * DAY),
    stripeInvoiceHostedUrl:
      kind === "open-no-url" ? null : "https://example.test/hosted",
    campaign: { id: `cmp_${i}`, name: `Spring Launch ${i}` },
  };
}

const settings: Settings = {
  id: "b1",
  billingEmail: "billing@example.test",
  billingAddress: null,
  taxId: null,
  taxIdType: null,
  currency: "EUR",
  paymentTerms: 30,
  invoiceRecipients: [],
};

function sets(): { name: string; invoices: Invoice[] }[] {
  const out = [{ name: "none", invoices: [] as Invoice[] }];
  kinds.forEach((kind, i) => {
    out.push({ name: kind, invoices: [invoice(kind, i, "eur")] });
  });
  out.push({
    name: "all-kinds",
    invoices: kinds.map((kind, i) => invoice(kind, 10 + i, "eur")),
  });
  out.push({
    name: "two-currencies-unpaid",
    invoices: [
      invoice("open-due-later", 20, "eur"),
      invoice("open-overdue", 21, "usd"),
    ],
  });
  return out;
}

async function render(invoices: Invoice[]) {
  resolve(getBrandInvoices, invoices);
  resolve(getBrandBillingSettings, settings);
  return renderState(
    invoices.map((i) => i.stripeInvoiceStatus).join(",") || "none",
    invoices,
    await BrandInvoicesPage(),
  );
}

const stripeWords = /\b(void|uncollectible|draft|Open)\b/;

let states: RenderedState<Invoice[]>[] = [];

describe("brand invoices page over every visible invoice state", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(today);
    states = await renderStates(
      sets().map((set) => set.invoices),
      render,
    );
  });
  afterAll(async () => {
    vi.useRealTimers();
    await shootStates("brand-invoices", states, { width: 1100 });
  });

  it("shows brands no Stripe status word, and Pay invoice on each payable invoice", () => {
    expect(
      checkStates(states, {
        refusals: [],
        rules: [
          (_, text) =>
            stripeWords.test(text) ? "shows a Stripe status word" : null,
          (s, text) => {
            const payable = s.facts.filter(
              (i) =>
                i.stripeInvoiceStatus === "open" && i.stripeInvoiceHostedUrl,
            ).length;
            const pays = text.match(/Pay invoice/g)?.length ?? 0;
            return payable > 0 === pays > 0
              ? null
              : `${pays} Pay invoice for ${payable} payable invoices`;
          },
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1115: does not say one invoice per campaign when a replacement invoice exists (billing.md, Replacement invoice)", async () => {
    const closed = invoice("uncollectible", 30, "eur");
    const replacement = {
      ...invoice("open-due-later", 31, "eur"),
      campaign: closed.campaign,
    };
    const { html } = await render([replacement, closed]);
    expect(html).toContain("Spring Launch 30");
    expect(visibleText(html)).not.toContain("Each campaign has one invoice");
  });
});
