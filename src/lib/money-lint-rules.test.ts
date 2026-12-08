import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const RULES = {
  "stripe-write-needs-idempotency-key": "A retry of this Stripe write",
  "no-hand-built-idempotency-key": "Do not write an idempotency key by hand",
  "no-cents-arithmetic": "Cross between form values and cents",
};

const FAILS: Record<keyof typeof RULES, string[]> = {
  "stripe-write-needs-idempotency-key": [
    "stripe.transfers.create(params);",
    "stripe.transfers.create(params, { idempotencyKey: undefined });",
    "stripe.transfers.create(params, key ? undefined : { idempotencyKey: key });",
    "stripe.transfers.update(id, { metadata });",
    "stripe.invoices.pay(id, {}, { stripeAccount });",
    "stripe.invoices.finalizeInvoice(id, {}, options);",
    "stripe.v2.core.accounts.create(params);",
    "stripe.invoices.voidInvoice(id, {}, key ? { idempotencyKey: key } : undefined);",
    "client.invoices\n  .voidInvoice(id);",
  ],
  "no-hand-built-idempotency-key": [
    'send({ idempotencyKey: "payout-1" });',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture source
    "send({ idempotencyKey: `payout-${id}` });",
  ],
  "no-cents-arithmetic": [
    "const a = major * 100;",
    "const b = 100 * major;",
    "const c = cents / 100;",
    "total /= 100;",
    "const d = major * 100.0;",
    "const e = major * 1e2;",
    "const f = cents / 100.0;",
  ],
};

const PASSES = [
  "stripe.transfers.create(params, { idempotencyKey });",
  'stripe.invoices.pay(id, {}, { stripeAccount, idempotencyKey: stripeIdempotencyKey("payout", id, { step: "pay" }) });',
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture source
  "stripe.invoices.create(params, { idempotencyKey: `${idempotencyKey}-create` });",
  "stripe.invoices.retrieve(id);",
  "stripe.customers.listTaxIds(id);",
  "stripe.invoices.del(id);",
  "stripe.webhooks.constructEvent(body, signature, secret);",
  "const a = toCents(major) + toMajor(cents) + value / 1000;",
];

let dir: string;
let report: string[];

function write(path: string, content: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

function messagesFor(path: string) {
  return report.filter((line) => line.includes(`${path},`));
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "money-lint-"));
  const plugins = Object.keys(RULES).map((rule) => `./${rule}.grit`);
  for (const plugin of plugins) {
    copyFileSync(join(ROOT, "lint", plugin), join(dir, plugin));
  }
  write(
    "biome.json",
    JSON.stringify({ plugins, linter: { rules: { preset: "none" } } }),
  );
  for (const [rule, cases] of Object.entries(FAILS)) {
    cases.forEach((source, index) => {
      write(`src/${rule}-${index}.ts`, source);
    });
  }
  write("src/passes.ts", PASSES.join("\n"));
  write("src/lib/money.ts", "export const toMajor = (c) => c / 100;");

  let output: string;
  try {
    output = execFileSync(
      join(ROOT, "node_modules/.bin/biome"),
      ["lint", "--reporter=github", "--max-diagnostics=100", "."],
      { cwd: dir, encoding: "utf8", stdio: "pipe" },
    );
  } catch (error) {
    output = (error as { stdout: string }).stdout;
  }
  report = output.split("\n").filter((line) => line.startsWith("::error"));
}, 30_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("money lint rules", () => {
  it("are switched on in biome.json", () => {
    const { plugins } = JSON.parse(
      readFileSync(join(ROOT, "biome.json"), "utf8"),
    );
    expect(plugins).toEqual(
      expect.arrayContaining(
        Object.keys(RULES).map((rule) => `./lint/${rule}.grit`),
      ),
    );
  });

  for (const [rule, cases] of Object.entries(FAILS)) {
    it.each(cases.map((source, index) => [source, index]))(
      `${rule} fails on %s`,
      (_source, index) => {
        expect(messagesFor(`src/${rule}-${index}.ts`).join()).toContain(
          RULES[rule as keyof typeof RULES],
        );
      },
    );
  }

  it("passes the fixed forms and the money helpers", () => {
    expect(messagesFor("src/passes.ts")).toEqual([]);
    expect(messagesFor("src/lib/money.ts")).toEqual([]);
  });
});
