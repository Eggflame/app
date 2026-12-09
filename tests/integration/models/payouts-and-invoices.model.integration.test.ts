import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions/admin-campaign";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { resetActor } from "@/test/actor";
import { STRIPE_ROUTES } from "../../fakes";
import { seedAdmin } from "../../helpers/admin";
import { prisma } from "../../helpers/db";
import { wipeDatabase } from "../env";
import {
  activeCampaign,
  deliverWebhook,
  payBrandInvoice,
} from "../payouts/scenario";
import { forgetSessions } from "../session";
import { fake } from "../stripe";

/**
 * A plain model of payouts and brand invoices, written from
 * docs/domain/billing.md (Release gates, Release flow, Replacement invoice)
 * and docs/domain/campaigns.md (Void-revert). It imports no rule from `src/`,
 * so a step where the app and the model disagree is a finding in one of them.
 */

type InvoiceStatus = "draft" | "open" | "paid" | "void";

type Line = {
  amount: number;
  payout: boolean;
  released: boolean;
  attempted: boolean;
  refusals: number;
  tied: boolean | null;
};

type Model = {
  campaign: "active" | "draft" | "completed";
  invoices: InvoiceStatus[];
  lines: Line[];
  outage: boolean;
  balanceShort: boolean;
};

type Real = {
  campaignId: string;
  lineItemIds: string[];
  account: string;
};

const BALANCE = 100_000_000;

const latest = (model: Model) => model.invoices.at(-1);

function settleCompletion(model: Model) {
  if (
    model.campaign === "active" &&
    latest(model) === "paid" &&
    model.lines.every((line) => line.released)
  ) {
    model.campaign = "completed";
  }
}

function expectedKey(payoutId: string, refusals: number) {
  return refusals === 0
    ? `payout-${payoutId}`
    : `payout-${payoutId}-retry-${refusals}`;
}

type ReleaseOutcome = "released" | "already" | "refused" | "no-payout";

/**
 * One release, as billing.md states it: the released payout answers
 * `already_released`; the lock, an unpaid invoice (or, with the override, an
 * invoice that is not open) refuse before Stripe; a 500 keeps the key, a
 * refusal (`balance_insufficient`) steps it.
 */
function modelRelease(
  model: Model,
  index: number,
  allowUnpaid: boolean,
): ReleaseOutcome {
  const line = model.lines[index];
  if (!line.payout) return "no-payout";
  if (line.released) return "already";
  if (model.campaign !== "active") return "refused";
  const invoice = latest(model);
  const paid = invoice === "paid";
  if (!paid && !(allowUnpaid && invoice === "open")) return "refused";

  line.attempted = true;
  if (model.outage) {
    model.outage = false;
    return "refused";
  }
  if (model.balanceShort) {
    line.refusals += 1;
    return "refused";
  }
  line.released = true;
  line.tied = paid;
  return "released";
}

async function invoiceRows(real: Real) {
  return prisma.invoice.findMany({
    where: { campaignId: real.campaignId },
    orderBy: { createdAt: "asc" },
  });
}

async function payoutFor(real: Real, index: number) {
  return prisma.payout.findFirst({
    where: { lineItemId: real.lineItemIds[index] },
  });
}

function paidCharge(stripeInvoiceId: string) {
  const invoice = fake.services.stripe.store.invoices.get(stripeInvoiceId);
  return invoice?.payments.find((payment) => payment.status === "paid")?.charge;
}

/** Compares every fact the model holds with the database and the fake Stripe. */
async function expectAgreement(model: Model, real: Real) {
  const campaign = await prisma.campaign.findUniqueOrThrow({
    where: { id: real.campaignId },
  });
  expect(campaign.status, "campaign status").toBe(model.campaign);

  const invoices = await invoiceRows(real);
  expect(
    invoices.map((invoice) => invoice.stripeInvoiceStatus),
    "brand invoices, oldest first",
  ).toEqual(model.invoices);
  expect(
    invoices.filter((invoice) => invoice.stripeInvoiceStatus !== "void").length,
    "a campaign has at most one live brand invoice",
  ).toBeLessThanOrEqual(1);

  const charges = new Set(
    invoices.map((invoice) => paidCharge(invoice.stripeInvoiceId)),
  );

  for (const [index, line] of model.lines.entries()) {
    const payout = await payoutFor(real, index);
    expect(payout !== null, `line ${index} has a payout`).toBe(line.payout);
    if (!payout) continue;

    expect(payout.stripeTransferId !== null, `line ${index} released`).toBe(
      line.released,
    );
    expect(payout.transferRefusals ?? 0, `line ${index} refusals`).toBe(
      line.refusals,
    );
    expect(
      payout.transferAttemptedAt !== null,
      `line ${index} transfer attempted`,
    ).toBe(line.attempted);

    const transfers = [...fake.services.stripe.store.transfers.values()].filter(
      (transfer) => transfer.metadata.payout_id === payout.id,
    );
    expect(
      transfers,
      `line ${index}: a payout is transferred at most once`,
    ).toHaveLength(line.released ? 1 : 0);
    for (const transfer of transfers) {
      expect(transfer.destination).toBe(real.account);
      expect(
        transfer.amount,
        `line ${index}: the transfer is the creator's net share`,
      ).toBe(line.amount);
      expect(transfer.id).toBe(payout.stripeTransferId);
      expect(
        transfer.source_transaction !== null &&
          charges.has(transfer.source_transaction),
        `line ${index}: tied to the paid charge`,
      ).toBe(line.tied);
    }
  }
}

/** Every transfer request of the step used the key the refusals so far call for. */
function expectKeys(before: number, refusalsBefore: Map<number, number>) {
  const lineOf = new Map(
    [...payoutIds].map(([index, payoutId]) => [payoutId, index]),
  );
  const requests = fake.services
    .requests(STRIPE_ROUTES.createTransfer)
    .slice(before);
  for (const request of requests) {
    const { payout_id } = request.input.metadata as Record<string, string>;
    const index = lineOf.get(payout_id);
    expect(index, "a transfer request names a payout of the run").toBeDefined();
    expect(request.idempotencyKey).toBe(
      expectedKey(payout_id, refusalsBefore.get(index as number) ?? 0),
    );
  }
}

const payoutIds = new Map<number, string>();

async function refreshPayoutIds(real: Real) {
  payoutIds.clear();
  for (const index of real.lineItemIds.keys()) {
    const payout = await payoutFor(real, index);
    if (payout) payoutIds.set(index, payout.id);
  }
}

type Command = fc.AsyncCommand<Model, Real>;

async function step(model: Model, real: Real, act: () => Promise<void>) {
  await refreshPayoutIds(real);
  const refusalsBefore = new Map(
    model.lines.map((line, index) => [index, line.refusals]),
  );
  const before = fake.services.requests(STRIPE_ROUTES.createTransfer).length;
  await act();
  expectKeys(before, refusalsBefore);
  await expectAgreement(model, real);
}

class Release implements Command {
  constructor(
    readonly index: number,
    readonly allowUnpaid: boolean,
  ) {}
  check(model: Readonly<Model>) {
    return this.index < model.lines.length && model.lines[this.index].payout;
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const payoutId = payoutIds.get(this.index);
      if (!payoutId) throw new Error(`line ${this.index} has no payout`);
      const result = await adminReleaseSinglePayoutAction({
        payoutId,
        allowUnpaidInvoice: this.allowUnpaid,
      });
      const outcome = modelRelease(model, this.index, this.allowUnpaid);
      if (outcome === "released") {
        expect(result?.data?.amount).toBe(model.lines[this.index].amount);
        settleCompletion(model);
      } else if (outcome === "already") {
        expect(result?.data?.amount).toBe(0);
        settleCompletion(model);
      } else {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
      }
    });
  }
  toString() {
    return `release(${this.index}${this.allowUnpaid ? ", anyway" : ""})`;
  }
}

class BulkRelease implements Command {
  check(model: Readonly<Model>) {
    return model.lines.some((line) => line.payout);
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const indexes = [...payoutIds.keys()].sort();
      const result = await adminBulkReleasePayoutsAction({
        payoutIds: indexes.map((index) => payoutIds.get(index) as string),
      });
      let succeeded = 0;
      for (const index of indexes) {
        const outcome = modelRelease(model, index, false);
        if (outcome === "released" || outcome === "already") succeeded += 1;
      }
      settleCompletion(model);
      expect(result?.data?.succeeded).toBe(succeeded);
    });
  }
  toString() {
    return "bulkRelease";
  }
}

class PayInvoice implements Command {
  check(model: Readonly<Model>) {
    return latest(model) === "open";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      await payBrandInvoice(rows.at(-1)?.stripeInvoiceId as string);
      model.invoices[model.invoices.length - 1] = "paid";
      settleCompletion(model);
    });
  }
  toString() {
    return "payInvoice";
  }
}

class ReplayPaidWebhook implements Command {
  check(model: Readonly<Model>) {
    return model.invoices.includes("paid");
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const paid = rows.findLast((row) => row.stripeInvoiceStatus === "paid");
      const { status } = await deliverWebhook("invoice.paid", {
        id: paid?.stripeInvoiceId,
        object: "invoice",
      });
      expect(status).toBe(200);
    });
  }
  toString() {
    return "replayInvoicePaid";
  }
}

/** Void-revert from campaigns.md: unattempted payouts go, a fresh draft comes. */
function revert(model: Model) {
  model.invoices[model.invoices.length - 1] = "void";
  if (model.lines.some((line) => line.released)) return;
  if (model.campaign !== "active") return;
  model.campaign = "draft";
  for (const line of model.lines) {
    if (!line.attempted) line.payout = false;
  }
  model.invoices.push("draft");
}

class VoidInApp implements Command {
  check(model: Readonly<Model>) {
    return latest(model) !== "void";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const result = await adminVoidInvoiceAction({
        invoiceId: rows.at(-1)?.id as string,
      });
      const allowed =
        latest(model) === "open" && !model.lines.some((line) => line.released);
      if (!allowed) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      revert(model);
    });
  }
  toString() {
    return "voidInApp";
  }
}

class VoidInStripe implements Command {
  check(model: Readonly<Model>) {
    return latest(model) === "open";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const id = rows.at(-1)?.stripeInvoiceId as string;
      await stripe.invoices.voidInvoice(id);
      const { status } = await deliverWebhook("invoice.voided", {
        id,
        object: "invoice",
      });
      expect(status).toBe(200);
      revert(model);
    });
  }
  toString() {
    return "voidInStripe";
  }
}

class IssueReplacement implements Command {
  check() {
    return true;
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await adminIssueReplacementInvoiceAction({
        campaignId: real.campaignId,
      });
      const allowed =
        model.campaign === "active" &&
        model.lines.some((line) => line.released) &&
        latest(model) === "void";
      if (!allowed) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      model.invoices.push("open");
    });
  }
  toString() {
    return "issueReplacement";
  }
}

/** Activation from campaigns.md: the minted draft is finalized, lines without a payout get one. */
class Reactivate implements Command {
  check(model: Readonly<Model>) {
    return model.campaign === "draft";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await adminTransitionCampaignStatusAction({
        campaignId: real.campaignId,
        newStatus: "active",
      });
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      model.campaign = "active";
      model.invoices[model.invoices.length - 1] = "open";
      for (const line of model.lines) {
        if (line.payout) continue;
        Object.assign(line, {
          payout: true,
          released: false,
          attempted: false,
          refusals: 0,
          tied: null,
        });
      }
    });
  }
  toString() {
    return "reactivate";
  }
}

class StripeOutage implements Command {
  check(model: Readonly<Model>) {
    return !model.outage;
  }
  async run(model: Model) {
    await fake.client.failNext(STRIPE_ROUTES.createTransfer, { status: 500 });
    model.outage = true;
  }
  toString() {
    return "nextTransferGets500";
  }
}

class ShortBalance implements Command {
  constructor(readonly short: boolean) {}
  check(model: Readonly<Model>) {
    return model.balanceShort !== this.short;
  }
  async run(model: Model) {
    await fake.client.setBalance([
      { amount: this.short ? 0 : BALANCE, currency: "eur" },
    ]);
    model.balanceShort = this.short;
  }
  toString() {
    return this.short ? "balanceShort" : "balanceTopUp";
  }
}

async function freshWorld() {
  fake.services.reset();
  await wipeDatabase();
  resetActor();
  forgetSessions();
  await seedAdmin();
}

const scenario = fc.record({
  lineAmounts: fc.array(fc.integer({ min: 100, max: 50_000 }), {
    minLength: 1,
    maxLength: 3,
  }),
  platformFeeCents: fc.integer({ min: 0, max: 5_000 }),
});

const weighted = <T>(weight: number, arbitrary: fc.Arbitrary<T>) =>
  Array.from({ length: weight }, () => arbitrary);

const commands = (lines: number) => {
  const release = fc
    .tuple(fc.nat({ max: lines - 1 }), fc.boolean())
    .map(([index, anyway]) => new Release(index, anyway));
  return [
    ...weighted(5, release),
    fc.constant(new BulkRelease()),
    ...weighted(2, fc.constant(new PayInvoice())),
    fc.constant(new ReplayPaidWebhook()),
    fc.constant(new VoidInApp()),
    fc.constant(new VoidInStripe()),
    fc.constant(new IssueReplacement()),
    ...weighted(2, fc.constant(new Reactivate())),
    fc.constant(new StripeOutage()),
    ...weighted(
      3,
      fc.boolean().map((short) => new ShortBalance(short)),
    ),
  ];
};

const RUNS = Number(process.env.MODEL_RUNS) || 30;

describe("payouts and brand invoices model", () => {
  it(
    "agrees with the app over random command sequences",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          scenario.chain((chosen) =>
            fc.tuple(
              fc.constant(chosen),
              fc.commands(commands(chosen.lineAmounts.length), {
                maxCommands: 15,
              }),
            ),
          ),
          async ([chosen, cmds]) => {
            await freshWorld();
            const seeded = await activeCampaign(chosen);
            const real: Real = {
              campaignId: seeded.campaign.campaignId,
              lineItemIds: seeded.campaign.lineItemIds,
              account: seeded.creator.stripeAccountId,
            };
            const model: Model = {
              campaign: "active",
              invoices: ["open"],
              lines: chosen.lineAmounts.map((amount) => ({
                amount,
                payout: true,
                released: false,
                attempted: false,
                refusals: 0,
                tied: null,
              })),
              outage: false,
              balanceShort: false,
            };
            await fc.asyncModelRun(() => ({ model, real }), cmds);
          },
        ),
        { numRuns: RUNS },
      );
    },
    Math.max(300_000, RUNS * 5_000),
  );
});
