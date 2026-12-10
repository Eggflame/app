import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { asCents, toMajor } from "@/lib/money";
import { stripe } from "@/lib/stripe";
import { resetActor } from "@/test/actor";
import { STRIPE_ROUTES } from "../../fakes";
import type { RouteKey } from "../../fakes/routes";
import { seedAdmin } from "../../helpers/admin";
import { prisma } from "../../helpers/db";
import { stripeEvent } from "../../helpers/webhooks";
import { wipeDatabase } from "../env";
import { activeCampaign, deliverWebhook } from "../payouts/scenario";
import { forgetSessions } from "../session";
import { fake } from "../stripe";

/**
 * A plain model of payouts and brand invoices, written from
 * docs/domain/billing.md (Release gates, Release flow, Webhooks, Replacement
 * invoice) and docs/domain/campaigns.md (Activation, Cancellation,
 * Void-revert). It imports no rule from `src/`, so a step where the app and
 * the model disagree is a finding in one of them.
 */

type InvoiceStatus = "draft" | "open" | "paid" | "void";

type Invoice = {
  status: InvoiceStatus;
  total: number;
  refunded: number;
  refundedMirror: number;
  credited: number;
  creditedMirror: number;
};

type Line = {
  amount: number;
  payout: boolean;
  released: boolean;
  attempted: boolean;
  refusals: number;
  tied: boolean | null;
  issued: boolean;
  unrecorded: boolean;
  transferAmount: number;
  reversed: number;
  reversedMirror: number;
};

type StripeEvent = ReturnType<typeof stripeEvent>;

type Delivery = {
  event: StripeEvent;
  effect:
    | { kind: "invoice" }
    | { kind: "refund" | "credit"; invoice: number }
    | { kind: "reversal"; line: number };
};

type Model = {
  campaign: "active" | "draft" | "completed" | "cancelled";
  deleted: boolean;
  stuck: boolean;
  fee: number;
  invoices: Invoice[];
  lines: Line[];
  outage: boolean;
  balanceShort: boolean;
  events: Delivery[];
};

type Real = {
  campaignId: string;
  brandId: string;
  lineItemIds: string[];
  account: string;
  deletedStripeInvoiceId: string | null;
};

const BALANCE = 100_000_000;

const BEING_ACTIVATED =
  "This campaign is being activated. Try again in a moment.";

const BEING_SAVED = "This campaign is being saved. Try again in a moment.";

const latest = (model: Model) => model.invoices.at(-1) as Invoice;

const total = (model: Model) =>
  model.lines.reduce((sum, line) => sum + line.amount, model.fee);

const freshInvoice = (status: InvoiceStatus, amount: number): Invoice => ({
  status,
  total: amount,
  refunded: 0,
  refundedMirror: 0,
  credited: 0,
  creditedMirror: 0,
});

const freshLine = (amount: number): Line => ({
  amount,
  payout: true,
  released: false,
  attempted: false,
  refusals: 0,
  tied: null,
  issued: false,
  unrecorded: false,
  transferAmount: 0,
  reversed: 0,
  reversedMirror: 0,
});

const countsReleased = (line: Line) =>
  line.released && line.reversedMirror < line.transferAmount;

const adjusted = (invoice: Invoice) =>
  invoice.refundedMirror > 0 || invoice.creditedMirror > 0;

const live = (model: Readonly<Model>) => !model.deleted && !model.stuck;

function settleCompletion(model: Model) {
  if (
    model.campaign === "active" &&
    latest(model).status === "paid" &&
    model.lines.every((line) => line.payout && countsReleased(line))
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

function reachesTransfer(
  model: Readonly<Model>,
  index: number,
  allowUnpaid: boolean,
) {
  const line = model.lines[index];
  return (
    passesGates(model, index, allowUnpaid) && !line.released && !line.unrecorded
  );
}

function passesGates(
  model: Readonly<Model>,
  index: number,
  allowUnpaid: boolean,
) {
  const line = model.lines[index];
  if (!line.payout || (line.released && line.issued)) return false;
  if (model.campaign === "cancelled") return false;
  const paid = model.invoices.find((invoice) => invoice.status === "paid");
  if (paid) return !adjusted(paid);
  const invoice = latest(model);
  return allowUnpaid && invoice.status === "open" && !adjusted(invoice);
}

/**
 * One release, as billing.md states it: a payout with a transfer and a
 * self-billed invoice answers `already_released`; the lock, a refunded or
 * credited invoice and an unpaid invoice (or, with the override, an invoice
 * that is not open) refuse before Stripe; a recorded transfer only gets its
 * self-billed invoice; an attempted payout adopts the transfer Stripe holds; a
 * 500 keeps the key, a refusal (`balance_insufficient`) steps it. A card-paid
 * payout is tied to the charge while the gross released transfers of the
 * campaign plus this one stay within the paid invoice.
 */
function modelRelease(
  model: Model,
  index: number,
  allowUnpaid: boolean,
): ReleaseOutcome {
  const line = model.lines[index];
  if (!line.payout) return "no-payout";
  if (line.released && line.issued) return "already";
  if (!passesGates(model, index, allowUnpaid)) return "refused";

  if (line.released) {
    line.issued = true;
    return "released";
  }
  if (line.unrecorded) {
    Object.assign(line, {
      released: true,
      unrecorded: false,
      issued: true,
      tied: false,
    });
    return "released";
  }

  line.attempted = true;
  if (model.outage) {
    model.outage = false;
    return "refused";
  }
  if (model.balanceShort) {
    line.refusals += 1;
    return "refused";
  }
  const paid = model.invoices.find((invoice) => invoice.status === "paid");
  const others = model.lines.reduce(
    (sum, other) =>
      other !== line && other.released ? sum + other.transferAmount : sum,
    0,
  );
  Object.assign(line, {
    released: true,
    issued: true,
    transferAmount: line.amount,
    tied: paid !== undefined && others + line.amount <= paid.total,
  });
  return "released";
}

function revertIfDue(model: Model) {
  if (model.campaign !== "active") return;
  if (model.lines.some(countsReleased)) return;
  if (model.invoices.some((invoice) => invoice.status !== "void")) return;
  model.campaign = "draft";
  for (const [index, line] of model.lines.entries()) {
    if (!line.attempted)
      model.lines[index] = { ...freshLine(line.amount), payout: false };
  }
  model.invoices.push(freshInvoice("draft", total(model)));
}

function linkUnrecorded(model: Model) {
  const unrecorded = model.lines.filter(
    (line) => line.attempted && !line.released && line.unrecorded,
  );
  for (const line of unrecorded) {
    Object.assign(line, {
      released: true,
      unrecorded: false,
      issued: false,
      tied: false,
    });
  }
  return unrecorded.length > 0;
}

function activate(model: Model) {
  model.campaign = "active";
  Object.assign(latest(model), { status: "open", total: total(model) });
  for (const [index, line] of model.lines.entries()) {
    if (!line.payout) model.lines[index] = freshLine(line.amount);
  }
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

function stripeInvoice(id: string) {
  return fake.services.stripe.store.invoices.get(id);
}

function paidPayment(stripeInvoiceId: string) {
  return stripeInvoice(stripeInvoiceId)?.payments.find(
    (payment) => payment.status === "paid",
  );
}

function stripeSubtotal(stripeInvoiceId: string) {
  return [...fake.services.stripe.store.invoiceItems.values()]
    .filter((item) => item.invoice === stripeInvoiceId)
    .reduce((sum, item) => sum + item.amount, 0);
}

function campaignTransfers(real: Real) {
  return [...fake.services.stripe.store.transfers.values()].filter(
    (transfer) => transfer.metadata.campaign_id === real.campaignId,
  );
}

async function expectDeleted(real: Real) {
  expect(
    await prisma.campaign.findUnique({ where: { id: real.campaignId } }),
    "the deleted campaign is gone",
  ).toBeNull();
  expect(await invoiceRows(real), "its invoice rows are gone").toEqual([]);
  expect(
    await prisma.payout.count({ where: { campaignId: real.campaignId } }),
  ).toBe(0);
  expect(
    stripeInvoice(real.deletedStripeInvoiceId as string),
    "its Stripe draft is gone",
  ).toBeUndefined();
}

/** Compares every fact the model holds with the database and the fake Stripe. */
async function expectAgreement(model: Model, real: Real) {
  if (model.deleted) return expectDeleted(real);

  const campaign = await prisma.campaign.findUniqueOrThrow({
    where: { id: real.campaignId },
  });
  expect(campaign.status, "campaign status").toBe(model.campaign);

  const items = await prisma.campaignLineItem.findMany({
    where: { campaignId: real.campaignId },
  });
  const amounts = new Map(items.map((item) => [item.id, item.amount]));
  expect(
    real.lineItemIds.map((id) => amounts.get(id)),
    "line item amounts",
  ).toEqual(model.lines.map((line) => line.amount));

  const invoices = await invoiceRows(real);
  expect(
    invoices.map((invoice) => invoice.stripeInvoiceStatus),
    "brand invoices, oldest first",
  ).toEqual(model.invoices.map((invoice) => invoice.status));
  expect(
    invoices.filter((invoice) => invoice.stripeInvoiceStatus !== "void").length,
    "a campaign has at most one live brand invoice",
  ).toBeLessThanOrEqual(1);

  for (const [index, row] of invoices.entries()) {
    const expected = model.invoices[index];
    const held = stripeInvoice(row.stripeInvoiceId);
    expect(row.stripeInvoiceStatus, `invoice ${index} mirrors Stripe`).toBe(
      held?.status,
    );
    expect(stripeSubtotal(row.stripeInvoiceId), `invoice ${index} bills`).toBe(
      expected.total,
    );
    expect(row.amountRefunded ?? 0, `invoice ${index} refunded`).toBe(
      expected.refundedMirror,
    );
    expect(row.amountCredited ?? 0, `invoice ${index} credited`).toBe(
      expected.creditedMirror,
    );
  }
  if (latest(model).status !== "void") {
    expect(
      latest(model).total,
      "the live invoice bills the line items and the fee",
    ).toBe(total(model));
  }

  const charges = new Set(
    invoices.map((invoice) => paidPayment(invoice.stripeInvoiceId)?.charge),
  );

  for (const [index, line] of model.lines.entries()) {
    expect(
      await prisma.payout.count({
        where: { lineItemId: real.lineItemIds[index] },
      }),
      `line ${index} has at most one payout`,
    ).toBe(line.payout ? 1 : 0);
    const payout = await payoutFor(real, index);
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
    expect(payout.transferAmountReversed ?? 0, `line ${index} reversed`).toBe(
      line.reversedMirror,
    );
    expect(
      await prisma.selfBilledInvoice.count({ where: { payoutId: payout.id } }),
      `line ${index} self-billed invoices`,
    ).toBe(line.issued ? 1 : 0);
    if (line.issued) {
      expect(payout.selfBillingStatus, `line ${index} issued`).toBe("issued");
    }

    const transfers = [...fake.services.stripe.store.transfers.values()].filter(
      (transfer) => transfer.metadata.payout_id === payout.id,
    );
    expect(
      transfers,
      `line ${index}: a payout is transferred at most once`,
    ).toHaveLength(line.released || line.unrecorded ? 1 : 0);
    for (const transfer of transfers) {
      expect(transfer.destination).toBe(real.account);
      expect(transfer.amount, `line ${index}: the transferred amount`).toBe(
        line.transferAmount,
      );
      expect(
        transfer.amount_reversed,
        `line ${index}: reversed on Stripe`,
      ).toBe(line.reversed);
      if (line.unrecorded) continue;
      expect(transfer.id).toBe(payout.stripeTransferId);
      expect(
        transfer.source_transaction !== null &&
          charges.has(transfer.source_transaction),
        `line ${index}: tied to the paid charge`,
      ).toBe(line.tied);
    }
  }

  expect(
    campaignTransfers(real),
    "the campaign holds one transfer per transferred line",
  ).toHaveLength(
    model.lines.filter((line) => line.released || line.unrecorded).length,
  );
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
  if (!model.deleted) await refreshPayoutIds(real);
  const refusalsBefore = new Map(
    model.lines.map((line, index) => [index, line.refusals]),
  );
  const before = fake.services.requests(STRIPE_ROUTES.createTransfer).length;
  await act();
  expectKeys(before, refusalsBefore);
  await expectAgreement(model, real);
}

async function interleave<A, B>(
  route: RouteKey,
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[A, B]> {
  const held = fake.services.holdNext(route);
  const running = first();
  try {
    const reached = await Promise.race([
      held.arrived.then(() => true),
      running.then(
        () => false,
        () => false,
      ),
    ]);
    if (!reached) throw new Error(`never reached ${route}`);
    const other = await second();
    held.release();
    return [await running, other];
  } finally {
    held.release();
  }
}

async function record(model: Model, delivery: Delivery) {
  model.events.push(delivery);
  await deliver(model, delivery);
}

async function deliver(model: Model, { event, effect }: Delivery) {
  const { status } = await deliverWebhook(
    event.type,
    event.data.object as Record<string, unknown>,
    event,
  );
  expect(status, event.type).toBe(200);
  if (effect.kind === "refund" || effect.kind === "credit") {
    const invoice = model.invoices[effect.invoice];
    invoice.refundedMirror = invoice.refunded;
    invoice.creditedMirror = invoice.credited;
  } else if (effect.kind === "reversal") {
    const line = model.lines[effect.line];
    line.reversedMirror = line.reversed;
  } else if (event.type === "invoice.paid") {
    settleCompletion(model);
  } else if (event.type === "invoice.voided") {
    revertIfDue(model);
  }
}

function invoiceEvent(type: string, stripeInvoiceId: string): Delivery {
  return {
    event: stripeEvent(type, {
      id: stripeInvoiceId,
      object: "invoice",
      status: stripeInvoice(stripeInvoiceId)?.status,
    }),
    effect: { kind: "invoice" },
  };
}

function expectReleaseResult(
  result: Awaited<ReturnType<typeof adminReleaseSinglePayoutAction>>,
  outcome: ReleaseOutcome,
  amount: number,
) {
  if (outcome === "released") {
    expect(result?.data?.amount, JSON.stringify(result)).toBe(amount);
  } else if (outcome === "already") {
    expect(result?.data?.amount, JSON.stringify(result)).toBe(0);
  } else {
    expect(result?.serverError, JSON.stringify(result)).toBeDefined();
  }
}

function release(_real: Real, index: number, allowUnpaid: boolean) {
  const payoutId = payoutIds.get(index);
  if (!payoutId) throw new Error(`line ${index} has no payout`);
  return adminReleaseSinglePayoutAction({
    payoutId,
    allowUnpaidInvoice: allowUnpaid,
  });
}

class Release implements Command {
  constructor(
    readonly index: number,
    readonly allowUnpaid: boolean,
  ) {}
  check(model: Readonly<Model>) {
    return (
      live(model) &&
      this.index < model.lines.length &&
      model.lines[this.index].payout
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await release(real, this.index, this.allowUnpaid);
      const outcome = modelRelease(model, this.index, this.allowUnpaid);
      expectReleaseResult(result, outcome, model.lines[this.index].amount);
      if (outcome !== "refused") settleCompletion(model);
    });
  }
  toString() {
    return `release(${this.index}${this.allowUnpaid ? ", anyway" : ""})`;
  }
}

class OverlappingRelease implements Command {
  constructor(
    readonly index: number,
    readonly allowUnpaid: boolean,
    readonly atOnce = false,
  ) {}
  check(model: Readonly<Model>) {
    const line = model.lines[this.index];
    return (
      live(model) &&
      !model.outage &&
      line?.payout === true &&
      (this.atOnce || !(line.unrecorded || (line.released && !line.issued)))
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const once = () => release(real, this.index, this.allowUnpaid);
      const results =
        !this.atOnce && reachesTransfer(model, this.index, this.allowUnpaid)
          ? await interleave(STRIPE_ROUTES.createTransfer, once, once)
          : await Promise.all([once(), once()]);
      const outcome = modelRelease(model, this.index, this.allowUnpaid);
      const amount = model.lines[this.index].amount;
      for (const result of results) {
        if (outcome === "released") {
          expect(
            [amount, 0],
            `an overlapping release reports released or already released: ${JSON.stringify(result)}`,
          ).toContain(result?.data?.amount);
        } else {
          expectReleaseResult(result, outcome, amount);
        }
      }
      if (outcome !== "refused") settleCompletion(model);
    });
  }
  toString() {
    return `overlappingRelease(${this.index}${this.allowUnpaid ? ", anyway" : ""})`;
  }
}

class BulkRelease implements Command {
  check(model: Readonly<Model>) {
    return live(model) && model.lines.some((line) => line.payout);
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

class LostTransferWrite implements Command {
  constructor(readonly index: number) {}
  check(model: Readonly<Model>) {
    const line = model.lines[this.index];
    return (
      live(model) &&
      model.campaign === "active" &&
      line?.payout &&
      !line.released &&
      !line.unrecorded
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const payoutId = payoutIds.get(this.index) as string;
      const line = model.lines[this.index];
      await fake.client.seedTransfer({
        destination: real.account,
        amount: line.amount,
        currency: "eur",
        metadata: { payout_id: payoutId, campaign_id: real.campaignId },
      });
      await prisma.payout.updateMany({
        where: {
          id: payoutId,
          OR: [
            { transferAttemptedAt: null },
            { transferAttemptedAt: { isSet: false } },
          ],
        },
        data: { transferAttemptedAt: new Date() },
      });
      Object.assign(line, {
        attempted: true,
        unrecorded: true,
        transferAmount: line.amount,
      });
    });
  }
  toString() {
    return `lostTransferWrite(${this.index})`;
  }
}

class PayInvoice implements Command {
  check(model: Readonly<Model>) {
    return live(model) && latest(model).status === "open";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const id = rows.at(-1)?.stripeInvoiceId as string;
      await fake.client.payInvoice(id);
      latest(model).status = "paid";
      await record(model, invoiceEvent("invoice.paid", id));
    });
  }
  toString() {
    return "payInvoice";
  }
}

class Redeliver implements Command {
  constructor(readonly pick: number) {}
  check(model: Readonly<Model>) {
    return !model.deleted && model.events.length > 0;
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      await deliver(model, model.events[this.pick % model.events.length]);
    });
  }
  toString() {
    return `redeliver(${this.pick})`;
  }
}

class VoidInApp implements Command {
  check(model: Readonly<Model>) {
    return live(model) && latest(model).status !== "void";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const row = rows.at(-1);
      const result = await adminVoidInvoiceAction({
        invoiceId: row?.id as string,
      });
      const allowed =
        latest(model).status === "open" &&
        !model.lines.some(countsReleased) &&
        !linkUnrecorded(model);
      if (!allowed) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      latest(model).status = "void";
      revertIfDue(model);
      model.events.push(
        invoiceEvent("invoice.voided", row?.stripeInvoiceId as string),
      );
    });
  }
  toString() {
    return "voidInApp";
  }
}

class VoidInStripe implements Command {
  check(model: Readonly<Model>) {
    return live(model) && latest(model).status === "open";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const rows = await invoiceRows(real);
      const id = rows.at(-1)?.stripeInvoiceId as string;
      await stripe.invoices.voidInvoice(id);
      latest(model).status = "void";
      await record(model, invoiceEvent("invoice.voided", id));
    });
  }
  toString() {
    return "voidInStripe";
  }
}

class Cancel implements Command {
  check(model: Readonly<Model>) {
    return live(model);
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await adminTransitionCampaignStatusAction({
        campaignId: real.campaignId,
        newStatus: "cancelled",
      });
      const allowed =
        model.campaign === "active" &&
        !model.invoices.some((invoice) => invoice.status === "paid") &&
        !model.lines.some(countsReleased) &&
        !linkUnrecorded(model);
      if (!allowed) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      const rows = await invoiceRows(real);
      for (const [index, invoice] of model.invoices.entries()) {
        if (invoice.status !== "open") continue;
        invoice.status = "void";
        model.events.push(
          invoiceEvent("invoice.voided", rows[index].stripeInvoiceId),
        );
      }
      for (const [index, line] of model.lines.entries()) {
        if (!line.attempted) {
          model.lines[index] = { ...freshLine(line.amount), payout: false };
        }
      }
      model.campaign = "cancelled";
    });
  }
  toString() {
    return "cancel";
  }
}

class IssueReplacement implements Command {
  check(model: Readonly<Model>) {
    return live(model);
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await adminIssueReplacementInvoiceAction({
        campaignId: real.campaignId,
      });
      const allowed =
        model.campaign === "active" &&
        model.lines.some(countsReleased) &&
        latest(model).status === "void";
      if (!allowed) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      model.invoices.push(freshInvoice("open", total(model)));
      const id = (await invoiceRows(real)).at(-1)?.stripeInvoiceId as string;
      model.events.push(invoiceEvent("invoice.finalized", id));
    });
  }
  toString() {
    return "issueReplacement";
  }
}

function activateAction(real: Real) {
  return adminTransitionCampaignStatusAction({
    campaignId: real.campaignId,
    newStatus: "active",
  });
}

async function afterActivation(model: Model, real: Real) {
  activate(model);
  const id = (await invoiceRows(real)).at(-1)?.stripeInvoiceId as string;
  model.events.push(invoiceEvent("invoice.finalized", id));
}

class Activate implements Command {
  check(model: Readonly<Model>) {
    return live(model);
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await activateAction(real);
      if (model.campaign !== "draft") {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      await afterActivation(model, real);
    });
  }
  toString() {
    return "activate";
  }
}

class DoubleActivate implements Command {
  constructor(readonly held: boolean) {}
  check(model: Readonly<Model>) {
    return live(model) && model.campaign === "draft";
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const once = () => activateAction(real);
      const results = this.held
        ? await interleave(STRIPE_ROUTES.sendInvoice, once, once)
        : await Promise.all([once(), once()]);
      expect(
        results.filter((result) => result?.data).length,
        `exactly one activation wins: ${JSON.stringify(results)}`,
      ).toBe(1);
      await afterActivation(model, real);
    });
  }
  toString() {
    return `doubleActivate(${this.held ? "held at send" : "at once"})`;
  }
}

async function editLine(real: Real, index: number, amount: number) {
  const items = await prisma.campaignLineItem.findMany({
    where: { campaignId: real.campaignId },
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  return adminUpdateCampaignAction({
    id: real.campaignId,
    brandId: real.brandId,
    data: {
      lineItems: real.lineItemIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) throw new Error(`line item ${id} is gone`);
        return {
          id,
          description: item.description ?? undefined,
          creatorId: item.creatorId,
          amount: toMajor(asCents(position === index ? amount : item.amount)),
        };
      }),
    },
  });
}

class EditLine implements Command {
  constructor(
    readonly index: number,
    readonly amount: number,
  ) {}
  check(model: Readonly<Model>) {
    return (
      live(model) &&
      this.index < model.lines.length &&
      model.lines[this.index].amount !== this.amount
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const result = await editLine(real, this.index, this.amount);
      if (model.campaign !== "draft") {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      model.lines[this.index].amount = this.amount;
      latest(model).total = total(model);
    });
  }
  toString() {
    return `edit(${this.index}, ${this.amount})`;
  }
}

class EditWhileActivating implements Command {
  constructor(
    readonly index: number,
    readonly amount: number,
    readonly hold: "finalize" | "send",
  ) {}
  check(model: Readonly<Model>) {
    return (
      live(model) &&
      model.campaign === "draft" &&
      this.index < model.lines.length &&
      model.lines[this.index].amount !== this.amount
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const save = () => editLine(real, this.index, this.amount);
      const go = () => activateAction(real);
      const [activated, saved] = await interleave(
        this.hold === "finalize"
          ? STRIPE_ROUTES.finalizeInvoice
          : STRIPE_ROUTES.sendInvoice,
        go,
        save,
      );
      expect(activated?.data, JSON.stringify(activated)).toBeDefined();
      expect(saved?.serverError, JSON.stringify(saved)).toBe(BEING_ACTIVATED);
      await afterActivation(model, real);
    });
  }
  toString() {
    return `editWhileActivating(${this.index}, ${this.amount}, ${this.hold})`;
  }
}

class SaveRacesActivation implements Command {
  constructor(
    readonly index: number,
    readonly amount: number,
  ) {}
  check(model: Readonly<Model>) {
    return (
      live(model) &&
      model.campaign === "draft" &&
      this.index < model.lines.length &&
      model.lines[this.index].amount !== this.amount &&
      latest(model).status === "draft"
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const saveHeld = fake.services.holdNext(STRIPE_ROUTES.getInvoice);
      const saving = editLine(real, this.index, this.amount);
      try {
        const reached = await Promise.race([
          saveHeld.arrived.then(() => true),
          saving.then(
            () => false,
            () => false,
          ),
        ]);
        if (!reached)
          throw new Error(`never reached ${STRIPE_ROUTES.getInvoice}`);
        const finalizesBefore = fake.services.requests(
          STRIPE_ROUTES.finalizeInvoice,
        ).length;
        const activated = await activateAction(real);
        expect(activated?.serverError, JSON.stringify(activated)).toBe(
          BEING_SAVED,
        );
        expect(
          fake.services.requests(STRIPE_ROUTES.finalizeInvoice),
          "an activation that meets a save in flight finalizes nothing",
        ).toHaveLength(finalizesBefore);
        saveHeld.release();
        const saved = await saving;
        expect(saved?.data, JSON.stringify(saved)).toBeDefined();
      } finally {
        saveHeld.release();
      }
      model.lines[this.index].amount = this.amount;
      latest(model).total = total(model);
    });
  }
  toString() {
    return `saveRacesActivation(${this.index}, ${this.amount})`;
  }
}

class FinalizeInStripe implements Command {
  check(model: Readonly<Model>) {
    return (
      live(model) &&
      model.campaign === "draft" &&
      latest(model).status === "draft"
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const id = (await invoiceRows(real)).at(-1)?.stripeInvoiceId as string;
      await stripe.invoices.finalizeInvoice(id);
      latest(model).status = "open";
      await record(model, invoiceEvent("invoice.finalized", id));

      const finalizes = fake.services.requests(
        STRIPE_ROUTES.finalizeInvoice,
      ).length;
      const result = await activateAction(real);
      expect(result?.serverError, JSON.stringify(result)).toBeDefined();
      expect(
        fake.services.requests(STRIPE_ROUTES.finalizeInvoice),
        "activation never finalizes an invoice that is not a draft",
      ).toHaveLength(finalizes);
      model.stuck = true;
    });
  }
  toString() {
    return "finalizeInStripe";
  }
}

class Delete implements Command {
  check(model: Readonly<Model>) {
    return live(model);
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const stripeInvoiceId = (await invoiceRows(real)).at(-1)
        ?.stripeInvoiceId as string;
      const result = await adminDeleteCampaignAction({
        id: real.campaignId,
        brandId: real.brandId,
      });
      if (
        model.campaign !== "draft" ||
        model.lines.some((line) => line.payout)
      ) {
        expect(result?.serverError, JSON.stringify(result)).toBeDefined();
        return;
      }
      expect(result?.data, JSON.stringify(result)).toBeDefined();
      model.deleted = true;
      real.deletedStripeInvoiceId = stripeInvoiceId;
    });
  }
  toString() {
    return "delete";
  }
}

function paidIndex(model: Readonly<Model>) {
  return model.invoices.findIndex((invoice) => invoice.status === "paid");
}

class Refund implements Command {
  constructor(
    readonly amount: number,
    readonly now: boolean,
  ) {}
  check(model: Readonly<Model>) {
    const index = paidIndex(model);
    return (
      !model.deleted &&
      index >= 0 &&
      model.invoices[index].refunded < model.invoices[index].total
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const index = paidIndex(model);
      const id = (await invoiceRows(real))[index].stripeInvoiceId;
      const payment = paidPayment(id);
      if (!payment) throw new Error(`invoice ${index} has no paid charge`);
      const invoice = model.invoices[index];
      const amount = Math.min(this.amount, invoice.total - invoice.refunded);
      await fake.client.refundCharge(payment.charge, amount);
      invoice.refunded += amount;
      const delivery: Delivery = {
        event: stripeEvent("charge.refunded", {
          id: payment.charge,
          object: "charge",
          payment_intent: payment.paymentIntent,
        }),
        effect: { kind: "refund", invoice: index },
      };
      if (this.now) await record(model, delivery);
      else model.events.push(delivery);
    });
  }
  toString() {
    return `refund(${this.amount}${this.now ? "" : ", event later"})`;
  }
}

class CreditNote implements Command {
  constructor(
    readonly amount: number,
    readonly now: boolean,
  ) {}
  check(model: Readonly<Model>) {
    const index = paidIndex(model);
    return (
      !model.deleted &&
      index >= 0 &&
      model.invoices[index].credited < model.invoices[index].total
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const index = paidIndex(model);
      const invoice = model.invoices[index];
      const amount = Math.min(this.amount, invoice.total - invoice.credited);
      const stripeInvoiceId = (await invoiceRows(real))[index].stripeInvoiceId;
      const id = await fake.client.createCreditNote(stripeInvoiceId, amount);
      invoice.credited += amount;
      const delivery: Delivery = {
        event: stripeEvent("credit_note.created", {
          id,
          object: "credit_note",
          invoice: stripeInvoiceId,
        }),
        effect: { kind: "credit", invoice: index },
      };
      if (this.now) await record(model, delivery);
      else model.events.push(delivery);
    });
  }
  toString() {
    return `creditNote(${this.amount}${this.now ? "" : ", event later"})`;
  }
}

class ReverseTransfer implements Command {
  constructor(
    readonly index: number,
    readonly full: boolean,
    readonly now: boolean,
  ) {}
  check(model: Readonly<Model>) {
    const line = model.lines[this.index];
    return (
      !model.deleted &&
      line !== undefined &&
      line.released &&
      line.reversed < line.transferAmount
    );
  }
  async run(model: Model, real: Real) {
    await step(model, real, async () => {
      const payout = await payoutFor(real, this.index);
      const transferId = payout?.stripeTransferId as string;
      const line = model.lines[this.index];
      const amount = this.full
        ? line.transferAmount
        : Math.max(1, Math.floor(line.transferAmount / 2));
      await fake.client.reverseTransfer(transferId, amount);
      line.reversed = Math.min(line.transferAmount, line.reversed + amount);
      const delivery: Delivery = {
        event: stripeEvent("transfer.reversed", {
          id: transferId,
          object: "transfer",
        }),
        effect: { kind: "reversal", line: this.index },
      };
      if (this.now) await record(model, delivery);
      else model.events.push(delivery);
    });
  }
  toString() {
    return `reverse(${this.index}, ${this.full ? "full" : "part"}${this.now ? "" : ", event later"})`;
  }
}

class StripeOutage implements Command {
  check(model: Readonly<Model>) {
    return live(model) && !model.outage;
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
    return live(model) && model.balanceShort !== this.short;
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

type Scenario = { lineAmounts: number[]; platformFeeCents: number };

const weighted = <T>(weight: number, arbitrary: fc.Arbitrary<T>) =>
  Array.from({ length: weight }, () => arbitrary);

const lineAmount = fc.integer({ min: 100, max: 50_000 });

const families = (lines: number) => {
  const index = fc.nat({ max: lines - 1 });
  const release = fc
    .tuple(index, fc.boolean())
    .map(([at, anyway]) => new Release(at, anyway));
  const overlap = fc
    .tuple(index, fc.boolean())
    .map(([at, anyway]) => new OverlappingRelease(at, anyway));
  const lost = index.map((at) => new LostTransferWrite(at));
  const edit = fc
    .tuple(index, lineAmount)
    .map(([at, amount]) => new EditLine(at, amount));
  const saveRacesActivation = fc
    .tuple(index, lineAmount)
    .map(([at, amount]) => new SaveRacesActivation(at, amount));
  const editWhileActivating = fc
    .tuple(index, lineAmount, fc.constantFrom("finalize", "send"))
    .map(
      ([at, amount, hold]) =>
        new EditWhileActivating(at, amount, hold as "finalize" | "send"),
    );
  const later = fc.boolean();
  const money = fc.integer({ min: 1, max: 60_000 });
  const balance = fc.boolean().map((short) => new ShortBalance(short));

  const core = [
    ...weighted(5, release),
    fc.constant(new BulkRelease()),
    ...weighted(2, fc.constant(new PayInvoice())),
    fc.constant(new VoidInApp()),
    fc.constant(new VoidInStripe()),
    fc.constant(new IssueReplacement()),
    ...weighted(2, fc.constant(new Activate())),
    fc.constant(new StripeOutage()),
    ...weighted(3, balance),
    ...weighted(
      3,
      fc.nat().map((pick) => new Redeliver(pick)),
    ),
  ];
  return {
    core,
    release: [
      ...weighted(4, release),
      ...weighted(4, overlap),
      ...weighted(2, lost),
      fc.constant(new BulkRelease()),
      ...weighted(2, fc.constant(new PayInvoice())),
      ...weighted(2, fc.constant(new VoidInApp())),
      fc.constant(new VoidInStripe()),
      fc.constant(new Cancel()),
      ...weighted(2, fc.constant(new Activate())),
      fc.constant(new StripeOutage()),
      ...weighted(2, balance),
    ],
    activation: [
      ...weighted(2, fc.constant(new VoidInApp())),
      ...weighted(2, fc.constant(new VoidInStripe())),
      ...weighted(2, fc.constant(new Activate())),
      ...weighted(
        2,
        fc.boolean().map((held) => new DoubleActivate(held)),
      ),
      ...weighted(2, edit),
      ...weighted(2, editWhileActivating),
      ...weighted(2, saveRacesActivation),
      fc.constant(new FinalizeInStripe()),
      ...weighted(3, fc.constant(new Delete())),
      ...weighted(3, lost),
      ...weighted(2, release),
      fc.constant(new PayInvoice()),
      fc.constant(new Cancel()),
    ],
    deletion: [
      ...weighted(3, lost),
      ...weighted(2, release),
      fc.constant(new StripeOutage()),
      ...weighted(2, fc.constant(new VoidInStripe())),
      fc.constant(new VoidInApp()),
      fc.constant(new Activate()),
      ...weighted(3, fc.constant(new Delete())),
      edit,
    ],
    webhooks: [
      ...weighted(3, release),
      ...weighted(2, fc.constant(new PayInvoice())),
      ...weighted(
        2,
        fc.tuple(money, later).map(([a, l]) => new Refund(a, !l)),
      ),
      ...weighted(
        2,
        fc.tuple(money, later).map(([a, l]) => new CreditNote(a, !l)),
      ),
      ...weighted(
        2,
        fc
          .tuple(index, fc.boolean(), later)
          .map(([at, full, l]) => new ReverseTransfer(at, full, !l)),
      ),
      ...weighted(
        4,
        fc.nat().map((pick) => new Redeliver(pick)),
      ),
      fc.constant(new VoidInApp()),
      fc.constant(new VoidInStripe()),
      fc.constant(new IssueReplacement()),
      fc.constant(new Activate()),
      fc.constant(new Cancel()),
    ],
  };
};

const RUNS = Number(process.env.MODEL_RUNS) || 30;
const TIMEOUT = Math.max(300_000, RUNS * 5_000);

async function reproducesOnly(
  marker: string,
  attempts: number,
  run: () => Promise<void>,
) {
  let seen = false;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await run();
    } catch (error) {
      if (!String(error).includes(marker)) {
        console.error(error);
        return;
      }
      seen = true;
    }
  }
  if (seen) throw new Error(`reproduced: ${marker}`);
}

async function runModel(chosen: Scenario, cmds: Iterable<Command>) {
  await freshWorld();
  const seeded = await activeCampaign(chosen);
  const real: Real = {
    campaignId: seeded.campaign.campaignId,
    brandId: seeded.brand.brandId,
    lineItemIds: seeded.campaign.lineItemIds,
    account: seeded.creator.stripeAccountId,
    deletedStripeInvoiceId: null,
  };
  const model: Model = {
    campaign: "active",
    deleted: false,
    stuck: false,
    fee: chosen.platformFeeCents,
    invoices: [freshInvoice("open", seeded.totalCents)],
    lines: chosen.lineAmounts.map(freshLine),
    outage: false,
    balanceShort: false,
    events: [invoiceEvent("invoice.finalized", seeded.stripeInvoiceId)],
  };
  await fc.asyncModelRun(() => ({ model, real }), cmds);
}

function property(family: keyof ReturnType<typeof families>) {
  return fc.asyncProperty(
    scenario.chain((chosen) =>
      fc.tuple(
        fc.constant(chosen),
        fc.commands(families(chosen.lineAmounts.length)[family], {
          maxCommands: 15,
        }),
      ),
    ),
    async ([chosen, cmds]) => runModel(chosen, cmds),
  );
}

describe("payouts and brand invoices model", () => {
  it(
    "agrees with the app over random command sequences",
    async () => {
      await fc.assert(property("core"), {
        numRuns: RUNS,
        includeErrorInReport: true,
      });
    },
    TIMEOUT,
  );

  describe("invariant: replayed or overlapping releases make one transfer per payout", () => {
    it(
      "keeps one transfer and one self-billed invoice per payout through replays, overlaps, lost writes, voids and cancels",
      async () => {
        await fc.assert(property("release"), {
          numRuns: RUNS,
          includeErrorInReport: true,
        });
      },
      TIMEOUT,
    );

    it.fails(
      "keeps both releases successful when two releases of one payout run at once (#1048): overlappingRelease(0, anyway) at once, 40 times",
      async () => {
        await reproducesOnly(
          "the self-billed invoice could not be issued",
          40,
          () =>
            runModel({ lineAmounts: [19_192], platformFeeCents: 0 }, [
              new OverlappingRelease(0, true, true),
            ]),
        );
      },
      TIMEOUT,
    );
  });

  describe("invariant: a draft activates once, with one payout per line item, and the bill matches its line items", () => {
    it(
      "holds through double activations, edits while activating, dashboard finalizes and deletes",
      async () => {
        await fc.assert(property("activation"), {
          numRuns: RUNS,
          includeErrorInReport: true,
        });
      },
      TIMEOUT,
    );

    it(
      "refuses an activation while a save that passed its activation check holds the draft, then bills the saved amounts (#1051): voidInStripe, saveRacesActivation(0, 100), activate",
      async () => {
        await runModel({ lineAmounts: [19_192], platformFeeCents: 0 }, [
          new VoidInStripe(),
          new SaveRacesActivation(0, 100),
          new Activate(),
        ]);
      },
      TIMEOUT,
    );
  });

  describe("invariant: only a draft without payouts is deleted", () => {
    it(
      "refuses to delete a campaign that kept a payout through a void, and deletes a bare draft with its invoices",
      async () => {
        await fc.assert(property("deletion"), {
          numRuns: RUNS,
          includeErrorInReport: true,
        });
      },
      TIMEOUT,
    );
  });

  describe("invariant: webhook events in any order, with replays, end in the Stripe state", () => {
    it(
      "mirrors refunds, credit notes, reversals and invoice events whatever their order",
      async () => {
        await fc.assert(property("webhooks"), {
          numRuns: RUNS,
          includeErrorInReport: true,
        });
      },
      TIMEOUT,
    );
  });
});
