import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { grossCents, vatCents } from "@/features/campaigns/invoice-totals";
import { isCampaignLocked } from "@/features/campaigns/lock";
import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";
import {
  type CampaignStatus,
  canTransition,
  getNextStatuses,
  isCampaignComplete,
} from "@/features/campaigns/status";
import { canApprove, canUnapprove } from "@/features/deliverables/status";
import {
  canReleaseBeforeInvoicePaid,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";
import {
  isDeterministicRefusal,
  transferIdempotencyKey,
} from "@/features/payouts/transfer-refusal";
import { isPayoutReleased } from "@/features/payouts/transfer-state";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { asCents } from "@/lib/money";

type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";
type StripeError = { type: string; code?: string; statusCode?: number };
type StripeOutcome =
  | { kind: "success" }
  | { kind: "refusal"; error: StripeError }
  | { kind: "ambiguous-created"; error: StripeError }
  | { kind: "ambiguous-lost"; error: StripeError };
type ReleaseKind =
  | "released"
  | "already_released"
  | "ineligible"
  | "deferred"
  | "transfer_failed";

type Scenario = {
  lines: { amount: number; vat: VatTreatment }[];
  feeCents: number;
};

type Payout = {
  id: string;
  line: number;
  transferId: string | null;
  refusals: number;
  attempted: boolean;
  paidCents: number;
  reversed: boolean;
  keys: { key: string; refused: boolean; shouldRefuse: boolean }[];
};

class App {
  status: CampaignStatus = "draft";
  archived = false;
  invoice: InvoiceStatus = "draft";
  history: InvoiceStatus[] = [];
  approved: boolean[];
  payouts: Payout[] = [];
  stripeStored = new Map<
    string,
    { kind: "created"; transferId: string } | { kind: "refused" }
  >();
  transfersCreated = new Map<number, number>();
  createdForPayout = new Map<string, string>();
  stripeCalls = 0;
  private payoutCounter = 0;
  private transferCounter = 0;

  constructor(readonly scenario: Scenario) {
    this.approved = scenario.lines.map(() => false);
  }

  get locked(): boolean {
    return isCampaignLocked({
      status: this.status,
      archivedAt: this.archived ? new Date(0) : null,
    });
  }

  protectedSnapshot(): string {
    return JSON.stringify({
      status: this.status,
      approved: this.approved,
      payouts: this.payouts.map((payout) => [
        payout.id,
        payout.transferId,
        payout.refusals,
        payout.attempted,
      ]),
      history: this.history,
      stripeCalls: this.stripeCalls,
      created: [...this.transfersCreated],
    });
  }

  activate(): boolean {
    if (this.archived || !canTransition(this.status, "active")) return false;
    this.status = "active";
    this.invoice = "open";
    this.payouts = this.scenario.lines.map(
      (line, index) =>
        this.payouts.find((payout) => payout.line === index) ?? {
          id: `po_${++this.payoutCounter}`,
          line: index,
          transferId: null,
          refusals: 0,
          attempted: false,
          paidCents: grossCents(asCents(line.amount), line.vat),
          reversed: false,
          keys: [],
        },
    );
    return true;
  }

  approve(line: number): boolean {
    if (this.locked) return false;
    if (this.approved[line]) return false;
    if (!canApprove({ campaignStatus: this.status })) return false;
    this.approved[line] = true;
    return true;
  }

  unapprove(line: number): boolean {
    if (this.locked) return false;
    if (!this.approved[line]) return false;
    const payout = this.payouts.find((candidate) => candidate.line === line);
    if (
      !canUnapprove({
        payoutTransferId: payout?.transferId ?? null,
        transferAttempted: payout?.attempted ?? false,
      })
    ) {
      return false;
    }
    this.approved[line] = false;
    return true;
  }

  payInvoice(): boolean {
    if (this.invoice !== "open") return false;
    this.invoice = "paid";
    this.reconcile();
    return true;
  }

  private hasTransferAfterLookup(): boolean {
    if (this.payouts.some((payout) => payout.transferId)) return true;
    for (const payout of this.payouts) {
      const found = this.createdForPayout.get(payout.id);
      if (payout.attempted && found) this.record(payout, found);
    }
    return this.payouts.some((payout) => payout.transferId);
  }

  private dropUnattemptedPayouts() {
    this.payouts = this.payouts.filter((payout) => payout.attempted);
  }

  voidInvoice(): boolean {
    if (this.invoice !== "open") return false;
    if (this.hasTransferAfterLookup()) return false;
    this.invoice = "void";
    if (this.status === "active" && !this.archived) {
      this.dropUnattemptedPayouts();
      this.status = "draft";
      this.invoice = "draft";
    }
    return true;
  }

  killInvoiceInStripe(kind: "void" | "uncollectible"): boolean {
    if (this.invoice !== "open") return false;
    this.invoice = kind;
    return true;
  }

  issueReplacementInvoice(): boolean {
    const gate = canIssueReplacementInvoice({
      status: this.status,
      archived: this.archived,
      hasReleasedPayout: this.payouts.some((payout) => payout.transferId),
      latestInvoiceStatus: this.invoice,
    });
    if (!gate.ok) return false;
    this.history.push(this.invoice);
    this.invoice = "open";
    this.reconcile();
    return true;
  }

  reverseTransferInStripe(line: number): boolean {
    const payout = this.payouts.find(
      (candidate) =>
        candidate.line === line && candidate.transferId && !candidate.reversed,
    );
    if (!payout) return false;
    payout.reversed = true;
    return true;
  }

  setArchived(archived: boolean): boolean {
    if (this.status === "draft") return false;
    this.archived = archived;
    return true;
  }

  cancel(): boolean {
    if (this.archived) return false;
    if (!getNextStatuses(this.status).includes("cancelled")) return false;
    if (this.invoice === "paid") return false;
    if (this.hasTransferAfterLookup()) return false;
    if (this.invoice === "open") this.invoice = "void";
    this.dropUnattemptedPayouts();
    this.status = "cancelled";
    return true;
  }

  reconcile(): boolean {
    if (this.archived || this.status !== "active") return false;
    const complete = isCampaignComplete({
      deliverableStatuses: this.approved.map((value) =>
        value ? "approved" : "pending",
      ),
      invoicePaid: this.invoice === "paid",
      lineItemPayoutsReleased: this.scenario.lines.map((_, index) =>
        this.payouts
          .filter((payout) => payout.line === index)
          .map((payout) =>
            isPayoutReleased({
              stripeTransferId: payout.transferId,
              stripeTransferAmount: asCents(payout.paidCents),
              transferAmountReversed: payout.reversed
                ? asCents(payout.paidCents)
                : null,
            }),
          ),
      ),
    });
    if (complete) this.status = "completed";
    return complete;
  }

  release(
    line: number,
    allowUnpaid: boolean,
    outcome: StripeOutcome,
  ): ReleaseKind {
    const payout = this.payouts.find((candidate) => candidate.line === line);
    if (!payout || this.status === "draft") return "ineligible";
    if (payout.transferId) return "already_released";
    if (this.locked) return "ineligible";

    const input = {
      payout: { stripeTransferId: payout.transferId },
      invoice: {
        stripeInvoiceStatus: this.invoice,
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: null,
      },
      deliverable: { status: this.approved[line] ? "approved" : "pending" },
      lineItem: { amount: asCents(this.scenario.lines[line].amount) },
    };
    const open =
      allowUnpaid && canReleaseBeforeInvoicePaid({ ...input, currency: "EUR" });
    if (!releasablePayoutGate(input).eligible && !open) return "deferred";

    const adopted = this.createdForPayout.get(payout.id);
    if (payout.attempted && adopted) {
      return this.record(payout, adopted);
    }

    const refusals = payout.refusals;
    const key = transferIdempotencyKey(payout.id, refusals);
    payout.attempted = true;
    this.stripeCalls += 1;

    const stored = this.stripeStored.get(key);
    let error: StripeError | null;
    if (stored?.kind === "created") error = null;
    else if (stored?.kind === "refused") error = REPLAYED_REFUSAL;
    else error = this.callStripe(payout, key, outcome);

    const refused = error !== null && isDeterministicRefusal(error);
    payout.keys.push({
      key,
      refused,
      shouldRefuse: outcome.kind === "refusal" || stored?.kind === "refused",
    });
    if (error === null) {
      const created = this.stripeStored.get(key);
      if (created?.kind !== "created")
        throw new Error("Stripe lost a transfer");
      return this.record(payout, created.transferId);
    }
    if (refused) payout.refusals = refusals + 1;
    return "transfer_failed";
  }

  private callStripe(
    payout: Payout,
    key: string,
    outcome: StripeOutcome,
  ): StripeError | null {
    if (outcome.kind === "refusal") {
      this.stripeStored.set(key, { kind: "refused" });
      return outcome.error;
    }
    if (outcome.kind === "ambiguous-lost") return outcome.error;

    const transferId = `tr_${++this.transferCounter}`;
    this.stripeStored.set(key, { kind: "created", transferId });
    this.transfersCreated.set(
      payout.line,
      (this.transfersCreated.get(payout.line) ?? 0) + 1,
    );
    this.createdForPayout.set(payout.id, transferId);
    return outcome.kind === "success" ? null : outcome.error;
  }

  private record(payout: Payout, transferId: string): ReleaseKind {
    payout.transferId = transferId;
    this.reconcile();
    return "released";
  }
}

const REPLAYED_REFUSAL: StripeError = {
  type: "StripeInvalidRequestError",
  statusCode: 400,
  code: "resource_missing",
};

type Spec = {
  status: CampaignStatus;
  archived: boolean;
  invoice: InvoiceStatus;
  replacements: number;
  seeded: boolean;
  approved: boolean[];
  released: boolean[];
  reversed: boolean[];
  orphan: boolean[];
};

function initialSpec(scenario: Scenario): Spec {
  const flags = scenario.lines.map(() => false);
  return {
    status: "draft",
    archived: false,
    invoice: "draft",
    replacements: 0,
    seeded: false,
    approved: [...flags],
    released: [...flags],
    reversed: [...flags],
    orphan: [...flags],
  };
}

function specActivate(spec: Spec) {
  spec.status = "active";
  spec.invoice = "open";
  spec.seeded = true;
  spec.released = spec.released.map(() => false);
  spec.orphan = spec.orphan.map(() => false);
}

const locked = (spec: Spec) => spec.status === "cancelled" || spec.archived;
const allApprovedAndReleased = (spec: Spec) =>
  spec.approved.every(Boolean) &&
  spec.released.every((released, index) => released && !spec.reversed[index]);

function linkOrphans(spec: Spec) {
  if (spec.released.some(Boolean)) return;
  spec.orphan.forEach((orphan, index) => {
    if (!orphan) return;
    spec.released[index] = true;
    spec.orphan[index] = false;
  });
}

function specReconcile(spec: Spec): boolean {
  const complete =
    !spec.archived &&
    spec.status === "active" &&
    spec.invoice === "paid" &&
    allApprovedAndReleased(spec);
  if (complete) spec.status = "completed";
  return complete;
}

type Command = fc.Command<Spec, App>;

function command<Args>(
  label: string,
  args: Args,
  run: (spec: Spec, app: App, args: Args) => void,
  check: (spec: Spec) => boolean = () => true,
  mirrorsStripeWhenLocked = false,
): Command {
  return {
    check,
    run: (spec, app) => {
      const before = app.protectedSnapshot();
      const wasLocked = app.locked;
      run(spec, app, args);
      if (wasLocked && !mirrorsStripeWhenLocked) {
        expect(app.protectedSnapshot()).toBe(before);
      }
      assertInvariants(spec, app);
    },
    toString: () => `${label}(${JSON.stringify(args)})`,
  };
}

function assertProjection(spec: Spec, app: App) {
  expect({
    status: app.status,
    archived: app.archived,
    invoice: app.invoice,
    approved: app.approved,
    released: app.scenario.lines.map((_, index) =>
      app.payouts.some((payout) => payout.line === index && payout.transferId),
    ),
    reversed: app.scenario.lines.map((_, index) =>
      app.payouts.some((payout) => payout.line === index && payout.reversed),
    ),
  }).toEqual({
    status: spec.status,
    archived: spec.archived,
    invoice: spec.invoice,
    approved: spec.approved,
    released: spec.released,
    reversed: spec.reversed,
  });
}

function assertInvariants(spec: Spec, app: App) {
  assertProjection(spec, app);

  const { lines, feeCents } = app.scenario;
  const total = lines.reduce((sum, line) => sum + line.amount, 0) + feeCents;
  const creatorVat = lines.reduce(
    (sum, line) => sum + vatCents(asCents(line.amount), line.vat),
    0,
  );
  const released = app.payouts
    .filter((payout) => payout.transferId)
    .reduce((sum, payout) => sum + payout.paidCents, 0);
  expect(released).toBeLessThanOrEqual(total + creatorVat);

  for (const [line, created] of app.transfersCreated) {
    expect(created, `line item ${line} got more than one transfer`).toBe(1);
  }

  const everyKey = new Set<string>();
  for (const payout of app.payouts) {
    let refusalsSoFar = 0;
    payout.keys.forEach((entry, index) => {
      const expected =
        refusalsSoFar === 0
          ? `payout-${payout.id}`
          : `payout-${payout.id}-retry-${refusalsSoFar}`;
      expect(entry.key).toBe(expected);
      if (index > 0) {
        const previous = payout.keys[index - 1];
        expect(entry.key !== previous.key).toBe(previous.shouldRefuse);
      }
      if (index === 0 || entry.key !== payout.keys[index - 1].key) {
        expect(everyKey.has(entry.key)).toBe(false);
        everyKey.add(entry.key);
      }
      expect(entry.refused).toBe(entry.shouldRefuse);
      if (entry.shouldRefuse) refusalsSoFar += 1;
    });
    expect(payout.refusals).toBe(refusalsSoFar);
  }

  expect(app.history.length).toBe(spec.replacements);
  for (const dead of app.history) {
    expect(["void", "uncollectible"]).toContain(dead);
  }

  if (app.status === "completed") {
    expect(app.invoice).toBe("paid");
    expect(app.approved.every(Boolean)).toBe(true);
    for (let line = 0; line < lines.length; line += 1) {
      expect(
        app.payouts.some((payout) => payout.line === line && payout.transferId),
      ).toBe(true);
    }
  }
}

const refusalError: fc.Arbitrary<StripeError> = fc.oneof(
  fc.record({
    type: fc.constant("StripeInvalidRequestError"),
    statusCode: fc.constantFrom(400, 404),
    code: fc.constantFrom(
      "balance_insufficient",
      "resource_missing",
      "parameter_invalid_integer",
    ),
  }),
  fc.record({
    type: fc.constant("StripeCardError"),
    statusCode: fc.constant(402),
  }),
  fc.record({
    type: fc.constant("StripePermissionError"),
    statusCode: fc.constant(403),
  }),
);

const ambiguousError: fc.Arbitrary<StripeError> = fc.oneof(
  fc.record({
    type: fc.constant("StripeAPIError"),
    statusCode: fc.constantFrom(500, 502, 503),
  }),
  fc.record({ type: fc.constant("StripeConnectionError") }),
  fc.record({
    type: fc.constant("StripeRateLimitError"),
    statusCode: fc.constant(429),
  }),
  fc.record({
    type: fc.constant("StripeInvalidRequestError"),
    statusCode: fc.constant(409),
    code: fc.constant("lock_timeout"),
  }),
  fc.record({
    type: fc.constant("StripeInvalidRequestError"),
    statusCode: fc.constant(400),
    code: fc.constantFrom("idempotency_error", "idempotency_key_in_use"),
  }),
  fc.record({
    type: fc.constant("StripeAuthenticationError"),
    statusCode: fc.constant(401),
  }),
);

const outcome: fc.Arbitrary<StripeOutcome> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<StripeOutcome>({ kind: "success" }) },
  {
    weight: 2,
    arbitrary: refusalError.map<StripeOutcome>((error) => ({
      kind: "refusal",
      error,
    })),
  },
  {
    weight: 1,
    arbitrary: ambiguousError.map<StripeOutcome>((error) => ({
      kind: "ambiguous-created",
      error,
    })),
  },
  {
    weight: 1,
    arbitrary: ambiguousError.map<StripeOutcome>((error) => ({
      kind: "ambiguous-lost",
      error,
    })),
  },
);

const scenario: fc.Arbitrary<Scenario> = fc.record({
  lines: fc.array(
    fc.record({
      amount: fc.integer({ min: 1, max: 2_000_000 }),
      vat: fc.constantFrom<VatTreatment>(
        "nl_vat",
        "nl_vat_inclusive",
        "reverse_charge",
        "none",
      ),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  feeCents: fc.integer({ min: 0, max: 500_000 }),
});

function def<Args>(
  label: string,
  args: fc.Arbitrary<Args>,
  run: (spec: Spec, app: App, args: Args) => void,
  applicable: (spec: Spec, args: Args) => boolean,
  options: {
    weight?: number;
    always?: (spec: Spec) => boolean;
    mirrorsStripeWhenLocked?: boolean;
  } = {},
): fc.Arbitrary<Command>[] {
  const {
    weight = 1,
    always = () => true,
    mirrorsStripeWhenLocked = false,
  } = options;
  const valid = args.map((chosen) =>
    command(
      label,
      chosen,
      run,
      (spec) => always(spec) && applicable(spec, chosen),
      mirrorsStripeWhenLocked,
    ),
  );
  return [
    args.map((chosen) =>
      command(label, chosen, run, always, mirrorsStripeWhenLocked),
    ),
    ...Array.from({ length: weight }, () => valid),
  ];
}

const none = fc.constant(null);

function commandsFor(lineCount: number): fc.Arbitrary<Command>[] {
  const line = fc.nat(lineCount - 1);
  const release = fc.record({
    index: line,
    allowUnpaid: fc.boolean(),
    stripe: outcome,
  });
  return [
    ...def(
      "activate",
      none,
      (spec, app) => {
        const applied = app.activate();
        const expected = spec.status === "draft" && !spec.archived;
        expect(applied).toBe(expected);
        if (expected) specActivate(spec);
      },
      (spec) => spec.status === "draft",
      { weight: 2 },
    ),
    ...def(
      "approve",
      line,
      (spec, app, i) => {
        const applied = app.approve(i);
        const expected =
          !locked(spec) && spec.status === "active" && !spec.approved[i];
        expect(applied).toBe(expected);
        if (expected) spec.approved[i] = true;
      },
      (spec, i) =>
        !locked(spec) && spec.status === "active" && !spec.approved[i],
      { weight: 3 },
    ),
    ...def(
      "unapprove",
      line,
      (spec, app, i) => {
        const attempted = app.payouts.some((p) => p.line === i && p.attempted);
        const applied = app.unapprove(i);
        const expected =
          !locked(spec) && spec.approved[i] && !spec.released[i] && !attempted;
        expect(applied).toBe(expected);
        if (expected) spec.approved[i] = false;
      },
      (spec, i) => spec.approved[i],
    ),
    ...def(
      "payInvoice",
      none,
      (spec, app) => {
        const applied = app.payInvoice();
        expect(applied).toBe(spec.invoice === "open");
        if (spec.invoice === "open") {
          spec.invoice = "paid";
          specReconcile(spec);
        }
      },
      (spec) => spec.invoice === "open",
      { weight: 2 },
    ),
    ...def(
      "voidInvoice",
      none,
      (spec, app) => {
        const applied = app.voidInvoice();
        const expected =
          spec.invoice === "open" &&
          !spec.released.some(Boolean) &&
          !spec.orphan.some(Boolean);
        expect(applied).toBe(expected);
        if (spec.invoice === "open") linkOrphans(spec);
        if (!expected) return;
        spec.invoice = "void";
        if (spec.status === "active" && !spec.archived) {
          spec.status = "draft";
          spec.invoice = "draft";
          spec.seeded = false;
        }
      },
      (spec) => spec.invoice === "open",
      { mirrorsStripeWhenLocked: true },
    ),
    ...def(
      "killInvoiceInStripe",
      fc.constantFrom<"void" | "uncollectible">("void", "uncollectible"),
      (spec, app, kind) => {
        const applied = app.killInvoiceInStripe(kind);
        expect(applied).toBe(spec.invoice === "open");
        if (spec.invoice === "open") spec.invoice = kind;
      },
      (spec) => spec.invoice === "open" && spec.released.some(Boolean),
      { weight: 3 },
    ),
    ...def(
      "issueReplacementInvoice",
      none,
      (spec, app) => {
        const applied = app.issueReplacementInvoice();
        const expected =
          spec.status === "active" &&
          !spec.archived &&
          spec.released.some(Boolean) &&
          (spec.invoice === "void" || spec.invoice === "uncollectible");
        expect(applied).toBe(expected);
        if (!expected) return;
        spec.invoice = "open";
        spec.replacements += 1;
      },
      (spec) =>
        spec.status === "active" &&
        !spec.archived &&
        spec.released.some(Boolean) &&
        (spec.invoice === "void" || spec.invoice === "uncollectible"),
      { weight: 4 },
    ),
    ...def(
      "reverseTransferInStripe",
      line,
      (spec, app, i) => {
        const applied = app.reverseTransferInStripe(i);
        const expected = spec.released[i] && !spec.reversed[i];
        expect(applied).toBe(expected);
        if (expected) spec.reversed[i] = true;
      },
      (spec, i) => spec.released[i] && !spec.reversed[i],
      {
        weight: 2,
        always: (spec) => spec.invoice === "paid",
        mirrorsStripeWhenLocked: true,
      },
    ),
    ...def(
      "archive",
      none,
      (spec, app) => {
        const applied = app.setArchived(true);
        expect(applied).toBe(spec.status !== "draft");
        if (applied) spec.archived = true;
      },
      (spec) => spec.status !== "draft" && !spec.archived,
    ),
    ...def(
      "unarchive",
      none,
      (spec, app) => {
        const applied = app.setArchived(false);
        expect(applied).toBe(spec.status !== "draft");
        if (applied) spec.archived = false;
      },
      (spec) => spec.archived,
    ),
    ...def(
      "cancel",
      none,
      (spec, app) => {
        const applied = app.cancel();
        const allowed =
          !spec.archived && spec.status === "active" && spec.invoice !== "paid";
        const expected =
          allowed && !spec.released.some(Boolean) && !spec.orphan.some(Boolean);
        expect(applied).toBe(expected);
        if (allowed) linkOrphans(spec);
        if (!expected) return;
        if (spec.invoice === "open") spec.invoice = "void";
        spec.status = "cancelled";
        spec.seeded = false;
      },
      (spec) => spec.status === "active" && spec.invoice !== "paid",
    ),
    ...def(
      "releasePayout",
      release,
      (spec, app, args) => {
        const before = app.stripeCalls;
        const kind = app.release(args.index, args.allowUnpaid, args.stripe);
        const expected = specRelease(spec, args);

        expect(kind).toBe(expected);
        if (args.stripe.kind === "refusal") {
          expect(isDeterministicRefusal(args.stripe.error)).toBe(true);
        }
        if (
          args.stripe.kind === "ambiguous-created" ||
          args.stripe.kind === "ambiguous-lost"
        ) {
          expect(isDeterministicRefusal(args.stripe.error)).toBe(false);
        }
        if (expected === "ineligible" || expected === "deferred") {
          expect(app.stripeCalls).toBe(before);
        }
      },
      (spec, args) =>
        spec.seeded &&
        !spec.released[args.index] &&
        !locked(spec) &&
        spec.approved[args.index] &&
        (spec.invoice === "paid" ||
          (args.allowUnpaid && spec.invoice === "open")),
      { weight: 5 },
    ),
    ...def(
      "completeCheck",
      none,
      (spec, app) => {
        expect(app.reconcile()).toBe(specReconcile(spec));
      },
      () => true,
    ),
  ];
}

function specRelease(
  spec: Spec,
  args: { index: number; allowUnpaid: boolean; stripe: StripeOutcome },
): ReleaseKind {
  const { index, allowUnpaid, stripe } = args;
  if (!spec.seeded) return "ineligible";
  if (spec.released[index]) return "already_released";
  if (locked(spec)) return "ineligible";
  const paymentOk =
    spec.invoice === "paid" || (allowUnpaid && spec.invoice === "open");
  if (!paymentOk || !spec.approved[index]) return "deferred";
  if (spec.orphan[index]) {
    spec.released[index] = true;
    spec.orphan[index] = false;
    specReconcile(spec);
    return "released";
  }
  if (stripe.kind === "success") {
    spec.released[index] = true;
    specReconcile(spec);
    return "released";
  }
  if (stripe.kind === "ambiguous-created") spec.orphan[index] = true;
  return "transfer_failed";
}

describe("campaign lifecycle model", () => {
  it("keeps every invariant over random command sequences", () => {
    fc.assert(
      fc.property(
        scenario.chain((chosen) =>
          fc.tuple(
            fc.constant(chosen),
            fc.constantFrom<"draft" | "active" | "released">(
              "draft",
              "active",
              "released",
            ),
            fc.commands(commandsFor(chosen.lines.length), {
              maxCommands: 30,
              size: "max",
            }),
          ),
        ),
        ([chosen, start, commands]) => {
          fc.modelRun(() => {
            const model = initialSpec(chosen);
            const real = new App(chosen);
            if (start !== "draft") {
              real.activate();
              specActivate(model);
            }
            if (start === "released") {
              real.approve(0);
              real.release(0, true, { kind: "success" });
              model.approved[0] = true;
              model.released[0] = true;
            }
            return { model, real };
          }, commands);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("completes only once the invoice is paid, even when every payout was released early", () => {
    const app = new App({
      lines: [
        { amount: 1000, vat: "nl_vat" },
        { amount: 2000, vat: "none" },
      ],
      feeCents: 100,
    });
    app.activate();
    app.approve(0);
    app.approve(1);
    app.release(0, true, { kind: "success" });
    app.release(1, true, { kind: "success" });

    expect(app.reconcile()).toBe(false);
    expect(app.status).toBe("active");

    app.payInvoice();
    expect(app.status).toBe("completed");
  });

  it("does not complete while a released payout is fully reversed", () => {
    const app = new App({
      lines: [
        { amount: 1000, vat: "none" },
        { amount: 2000, vat: "none" },
      ],
      feeCents: 0,
    });
    app.activate();
    app.approve(0);
    app.approve(1);
    app.payInvoice();
    app.release(0, false, { kind: "success" });
    app.reverseTransferInStripe(0);
    app.release(1, false, { kind: "success" });

    expect(app.status).toBe("active");
    expect(app.release(0, false, { kind: "success" })).toBe("already_released");
    expect(app.transfersCreated.get(0)).toBe(1);
  });

  it("starts every key at payout-<id> and steps it only after a refusal", () => {
    const app = new App({
      lines: [{ amount: 1000, vat: "none" }],
      feeCents: 0,
    });
    app.activate();
    app.approve(0);
    app.payInvoice();

    const refusal: StripeOutcome = {
      kind: "refusal",
      error: { type: "StripeInvalidRequestError", statusCode: 400 },
    };
    const timeout: StripeOutcome = {
      kind: "ambiguous-lost",
      error: { type: "StripeConnectionError" },
    };
    app.release(0, false, timeout);
    app.release(0, false, refusal);
    app.release(0, false, refusal);
    app.release(0, false, { kind: "success" });

    expect(app.payouts[0].keys.map((entry) => entry.key)).toEqual([
      "payout-po_1",
      "payout-po_1",
      "payout-po_1-retry-1",
      "payout-po_1-retry-2",
    ]);
  });

  it("links a Transfer that exists on Stripe but was never recorded, and refuses the void", () => {
    const app = new App({
      lines: [{ amount: 1000, vat: "none" }],
      feeCents: 0,
    });
    app.activate();
    app.approve(0);
    app.release(0, true, {
      kind: "ambiguous-created",
      error: { type: "StripeConnectionError" },
    });

    expect(app.voidInvoice()).toBe(false);
    expect(app.payouts[0].transferId).toBe("tr_1");
    expect(app.invoice).toBe("open");

    app.activate();
    app.release(0, true, { kind: "success" });

    expect(app.transfersCreated.get(0)).toBe(1);
  });

  it("keeps a payout whose attempt left no Transfer, so the next release reuses its key", () => {
    const app = new App({
      lines: [{ amount: 1000, vat: "none" }],
      feeCents: 0,
    });
    app.activate();
    app.approve(0);
    app.release(0, true, {
      kind: "ambiguous-lost",
      error: { type: "StripeConnectionError" },
    });

    expect(app.voidInvoice()).toBe(true);
    expect(app.payouts.map((payout) => payout.id)).toEqual(["po_1"]);

    app.activate();
    app.approve(0);
    app.release(0, true, { kind: "success" });

    expect(app.transfersCreated.get(0)).toBe(1);
    expect(app.payouts.map((payout) => payout.id)).toEqual(["po_1"]);
  });
});
