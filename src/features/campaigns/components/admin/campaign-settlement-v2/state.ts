// UI mock for the settlement page. Everything here is in-memory fixture
// state driven by the mock page: no server actions, no db.
import { formatCurrency } from "@/lib/format";

export type MockLevel = "none" | "partial" | "all";
export type MockSelfBilledLevel = MockLevel | "failed";

export interface MockInitialState {
  status?: "draft" | "active" | "completed" | "cancelled";
  invoice?: "none" | "draft" | "open" | "paid" | "uncollectible" | "void";
  deliverables?: MockLevel;
  released?: MockLevel;
  selfBilled?: MockSelfBilledLevel;
  platformFee?: boolean;
}

export const CAMPAIGN_CURRENCY = "EUR";
export const DEFAULT_PLATFORM_FEE = 25_000;
export const BRAND_NAME = "Nordic Bloom";
export const PAYMENT_TERMS_DAYS = 30;
export const FX_RATES: Record<string, number> = { USD: 1.08, GBP: 0.85 };

export const CREATED_AT = new Date("2026-05-14T10:00:00Z");
export const DUE_DATE = new Date("2026-06-13T00:00:00Z");
const ACTIVATED_AT = new Date("2026-05-15T09:12:00Z");
const SENT_AT = new Date("2026-05-15T09:30:00Z");
const PAID_AT = new Date("2026-06-02T14:30:00Z");

export type V2Status = "draft" | "active" | "completed" | "cancelled";
export type V2InvoiceState =
  | "none"
  | "draft"
  | "open"
  | "paid"
  | "uncollectible"
  | "void";
export type V2SelfBilled = "pending" | "issued" | "failed";

export interface V2Creator {
  id: string;
  name: string;
  handle: string;
  currency: string;
  payoutMode: "auto" | "manual";
  brief: string;
  amount: number;
  approved: boolean;
  released: boolean;
  selfBilled: V2SelfBilled;
}

export interface V2Event {
  id: string;
  at: Date;
  label: string;
  action?: { label: string; href: string };
}

export interface V2State {
  status: V2Status;
  invoice: V2InvoiceState;
  name: string;
  brief: string;
  referenceId: string;
  platformFee: number;
  paidAt: Date | null;
  creators: V2Creator[];
  events: V2Event[];
}

export interface PoolCreator {
  id: string;
  name: string;
  handle: string;
  currency: string;
  payoutMode: "auto" | "manual";
  brief: string;
  amount: number;
}

export const CREATOR_POOL: PoolCreator[] = [
  {
    id: "cr_luna",
    name: "Luna Rivers",
    handle: "@lunarivers",
    currency: "USD",
    payoutMode: "auto",
    brief: "1 Reel + 3 Stories",
    amount: 120_000,
  },
  {
    id: "cr_milo",
    name: "Milo Chen",
    handle: "@milocreates",
    currency: "EUR",
    payoutMode: "manual",
    brief: "2 long-form YouTube integrations",
    amount: 350_000,
  },
  {
    id: "cr_aria",
    name: "Aria Novak",
    handle: "@arianovak",
    currency: "GBP",
    payoutMode: "auto",
    brief: "3 TikToks",
    amount: 80_000,
  },
  {
    id: "cr_sofia",
    name: "Sofia Marin",
    handle: "@sofiamarin",
    currency: "EUR",
    payoutMode: "manual",
    brief: "1 TikTok + 1 Story",
    amount: 90_000,
  },
  {
    id: "cr_noah",
    name: "Noah Brooks",
    handle: "@noahfilms",
    currency: "USD",
    payoutMode: "auto",
    brief: "1 YouTube short",
    amount: 60_000,
  },
];

export function convertedCents(creator: V2Creator): number | null {
  if (creator.currency === CAMPAIGN_CURRENCY) return null;
  const rate = FX_RATES[creator.currency];
  return rate ? Math.round(creator.amount * rate) : null;
}

export function payoutLabel(creator: V2Creator): string {
  const converted = convertedCents(creator);
  return converted !== null
    ? formatCurrency(converted, creator.currency)
    : formatCurrency(creator.amount, CAMPAIGN_CURRENCY);
}

export function lineTotal(state: V2State): number {
  return state.creators.reduce((sum, c) => sum + c.amount, 0);
}

export function invoiceTotal(state: V2State): number {
  return lineTotal(state) + state.platformFee;
}

export function releasedTotal(state: V2State): number {
  return state.creators
    .filter((c) => c.released)
    .reduce((sum, c) => sum + c.amount, 0);
}

export function settledCount(state: V2State): number {
  return state.creators.filter((c) => c.released && c.selfBilled === "issued")
    .length;
}

export function isEligible(state: V2State, creator: V2Creator): boolean {
  return (
    creator.approved &&
    !creator.released &&
    state.invoice === "paid" &&
    state.status !== "cancelled"
  );
}

export type NextAction =
  | { kind: "activate"; disabledReason?: string }
  | { kind: "retry-invoice" }
  | { kind: "resolve-invoice"; invoice: V2InvoiceState }
  | { kind: "retry-self-billed"; creatorId: string; creatorName: string }
  | { kind: "finalize" }
  | { kind: "release"; creatorIds: string[] }
  | { kind: "approve"; creatorIds: string[]; awaitingPayment: boolean }
  | { kind: "waiting-payment" }
  | { kind: "settled"; pendingSelfBilled: number }
  | { kind: "cancelled" };

export function deriveNextAction(state: V2State): NextAction {
  if (state.status === "cancelled") return { kind: "cancelled" };
  if (state.status === "draft") {
    return {
      kind: "activate",
      disabledReason:
        state.creators.length === 0
          ? "Add at least one line item first"
          : undefined,
    };
  }
  if (state.invoice === "none") return { kind: "retry-invoice" };
  if (state.invoice === "uncollectible" || state.invoice === "void") {
    return { kind: "resolve-invoice", invoice: state.invoice };
  }
  const failed = state.creators.find((c) => c.selfBilled === "failed");
  if (failed) {
    return {
      kind: "retry-self-billed",
      creatorId: failed.id,
      creatorName: failed.name,
    };
  }
  if (state.invoice === "draft") return { kind: "finalize" };
  const eligible = state.creators.filter((c) => isEligible(state, c));
  if (eligible.length > 0) {
    return { kind: "release", creatorIds: eligible.map((c) => c.id) };
  }
  const unapproved = state.creators.filter((c) => !c.approved);
  if (unapproved.length > 0) {
    return {
      kind: "approve",
      creatorIds: unapproved.map((c) => c.id),
      awaitingPayment: state.invoice !== "paid",
    };
  }
  if (state.invoice !== "paid") return { kind: "waiting-payment" };
  return {
    kind: "settled",
    pendingSelfBilled: state.creators.filter((c) => c.selfBilled === "pending")
      .length,
  };
}

let seedSeq = 0;
function seedEvent(
  at: Date,
  label: string,
  action?: V2Event["action"],
): V2Event {
  seedSeq += 1;
  return { id: `seed-${seedSeq}`, at, label, action };
}

function levelToCount(level: MockLevel | undefined): number {
  if (level === "all") return 3;
  if (level === "partial") return 1;
  return 0;
}

export function buildInitialState(initial?: MockInitialState): V2State {
  const status: V2Status = initial?.status ?? "active";
  const isDraft = status === "draft";
  let invoice: V2InvoiceState = isDraft ? "none" : (initial?.invoice ?? "open");
  if (status === "cancelled" && invoice !== "none" && invoice !== "paid") {
    invoice = "void";
  }
  const approvedCount = isDraft
    ? 0
    : levelToCount(initial?.deliverables ?? "partial");
  const releasedCount = isDraft ? 0 : levelToCount(initial?.released);
  const selfBilled = initial?.selfBilled ?? "none";
  const platformFee = initial?.platformFee === false ? 0 : DEFAULT_PLATFORM_FEE;

  const creators: V2Creator[] = CREATOR_POOL.slice(0, 3).map((pool, i) => {
    const released = i < releasedCount;
    let selfBilledState: V2SelfBilled = "pending";
    if (selfBilled === "all") selfBilledState = "issued";
    else if (selfBilled === "partial")
      selfBilledState = i === 0 ? "issued" : "pending";
    else if (selfBilled === "failed")
      selfBilledState = i === 0 ? "failed" : "issued";
    return {
      ...pool,
      approved: i < approvedCount,
      released,
      selfBilled: released ? selfBilledState : "pending",
    };
  });

  const state: V2State = {
    status,
    invoice,
    name: "Summer Skincare Launch",
    brief:
      "Introduce the new mineral SPF range across short-form video. Emphasise the reef-safe formula and the refill program. One key message per creator, no competitor mentions.",
    referenceId: "PO-2026-0142",
    platformFee,
    paidAt: invoice === "paid" ? PAID_AT : null,
    creators,
    events: [],
  };

  const events: V2Event[] = [seedEvent(CREATED_AT, "Draft campaign created")];
  if (!isDraft) {
    events.push(seedEvent(ACTIVATED_AT, "Campaign activated · payouts seeded"));
    if (invoice !== "none") {
      events.push(
        seedEvent(
          ACTIVATED_AT,
          `Draft invoice created · ${formatCurrency(invoiceTotal(state), CAMPAIGN_CURRENCY)}`,
          invoice === "draft"
            ? {
                label: "View in Stripe",
                href: "https://dashboard.stripe.com/invoices/in_mock",
              }
            : undefined,
        ),
      );
    }
    if (
      invoice === "open" ||
      invoice === "paid" ||
      invoice === "uncollectible" ||
      invoice === "void"
    ) {
      events.push(
        seedEvent(SENT_AT, `Invoice finalized and emailed to ${BRAND_NAME}`, {
          label: "View invoice",
          href: "https://invoice.stripe.com/i/mock",
        }),
      );
    }
    if (invoice === "paid") {
      events.push(seedEvent(PAID_AT, "Invoice paid by brand"));
    }
    if (invoice === "uncollectible" || invoice === "void") {
      events.push(seedEvent(PAID_AT, `Invoice marked ${invoice} in Stripe`));
    }
    creators.forEach((c, i) => {
      if (c.approved) {
        events.push(
          seedEvent(
            new Date(Date.UTC(2026, 4, 20 + i, 11)),
            `Approved ${c.name}'s deliverable`,
          ),
        );
      }
      if (c.released) {
        events.push(
          seedEvent(
            new Date(Date.UTC(2026, 5, 3, 9 + i)),
            `Released ${payoutLabel(c)} to ${c.name}`,
          ),
        );
        if (c.selfBilled === "issued") {
          events.push(
            seedEvent(
              new Date(Date.UTC(2026, 5, 3, 9 + i, 5)),
              `Self-billed invoice SB-00${i + 1} issued for ${c.name}`,
              {
                label: "View invoice",
                href: "https://invoice.stripe.com/i/mock",
              },
            ),
          );
        }
        if (c.selfBilled === "failed") {
          events.push(
            seedEvent(
              new Date(Date.UTC(2026, 5, 3, 9 + i, 5)),
              `Self-billed invoice for ${c.name} failed`,
            ),
          );
        }
      }
    });
    if (status === "completed") {
      events.push(
        seedEvent(
          new Date(Date.UTC(2026, 5, 3, 14)),
          "Campaign completed · all payouts released",
        ),
      );
    }
    if (status === "cancelled") {
      events.push(
        seedEvent(new Date(Date.UTC(2026, 5, 4, 10)), "Campaign cancelled"),
      );
    }
  }

  return { ...state, events };
}
