import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const BIOME = join(ROOT, "node_modules", ".bin", "biome");
const ROUTE_SUPPRESSION =
  "// biome-ignore-all lint/plugin/no-html-in-route-file:";

const LOOP = "one database call per item";
const LIMIT = "This list has no limit";
const ROUTE = "A route file only fetches and computes";
const UNUSED = "error lint/correctness/noUnusedFunctionParameters";
const MARKER = "asCents marks only a field read";
const FLOATING = "error lint/nursery/noFloatingPromises";
const MISUSED = "error lint/nursery/noMisusedPromises";
const SDK = "Nobody waits for this database or Stripe call";
const RELATION = "MongoDB looks up the related document for every row";
const RELATION_RULE = join(
  ROOT,
  "lint",
  "no-relation-filter-without-foreign-key.grit",
);

const FIXTURES: Record<string, string> = {
  "src/features/demo/loop-bad.ts": `
import { db } from "@/lib/prisma";
export async function sequential(ids: string[]) {
  for (const id of ids) {
    await db.campaign.findUnique({ where: { id } });
  }
}
export async function concurrent(ids: string[]) {
  return await Promise.all(ids.map((id) => db.payout.update({ where: { id }, data: {} })));
}
`,
  "src/features/demo/loop-good.ts": `
import { db } from "@/lib/prisma";
export async function batched(ids: string[]) {
  const rows = await db.campaign.findMany({ where: { id: { in: ids } }, take: ids.length });
  await db.$transaction(ids.map((id) => db.payout.update({ where: { id }, data: {} })));
  for (const row of await db.campaign.findMany({ take: 10 })) {
    console.log(row.id);
  }
  return rows.map((row) => row.id);
}
`,
  "src/features/demo/find-bad.ts": `
import { db } from "@/lib/prisma";
export const all = () => db.campaign.findMany({ where: { archivedAt: null } });
export const nested = () => db.campaign.findMany({ include: { lineItems: { take: 5 } } });
export const lookalike = () => db.campaign.findMany({ takeHome: 5 });
`,
  "src/features/demo/find-good.ts": `
import { db } from "@/lib/prisma";
export const page = () => db.campaign.findMany({ take: 50 });
export const short = (take: number) => db.campaign.findMany({ take });
export const quoted = () => db.campaign.findMany({ "take": 50 });
`,
  "src/features/demo/relation-bad.ts": `
import { db } from "@/lib/prisma";
declare const active: string | null;
export const scoped = (organizationId: string) =>
  db.campaign.count({ where: { brand: { organizationId }, status: "active" } });
export const nested = (organizationId: string) =>
  db.deliverable.count({ where: { lineItem: { campaign: { brand: { organizationId } } } } });
export const wrapped = () =>
  db.payout.count({ where: { stripeTransferId: null, campaign: { is: { status: "active" } } } });
export const quoted = (creatorId: string) =>
  db.payout.count({ where: { "lineItem": { creatorId } } });
export const included = (organizationId: string) =>
  db.brand.findFirst({
    where: { organizationId },
    include: { invoices: { where: { campaign: { status: "active" } }, take: 5 } },
  });
export const eachRelation = (creatorId: string) =>
  db.payout.count({ where: { lineItem: { creatorId }, campaign: { status: "active" } } });
export const notNullKey = (organizationId: string) =>
  db.campaign.count({ where: { brandId: { not: null }, brand: { organizationId } } });
export const sometimesKey = (organizationId: string) =>
  db.campaign.count({
    where: { brand: { organizationId }, ...(active ? { brandId: active } : {}) },
  });
export const either = (name: string) =>
  db.invoice.count({ where: { OR: [{ stripeInvoiceNumber: name }, { campaign: { name } }] } });
export const both = (organizationId: string) =>
  db.invoice.count({ where: { AND: { brand: { organizationId } } } });
export const andSpread = (status: string | null, organizationId: string) =>
  db.campaign.count({
    where: { ...(status && { status }), brand: { organizationId } },
  });
export const bareTernarySpread = (organizationId: string) =>
  db.campaign.count({
    where: { ...active ? { status: active } : {}, brand: { organizationId } },
  });
export const backRelations = () => [
  db.payout.count({ where: { selfBilledInvoice: { stripeInvoiceStatus: "paid" } } }),
  db.organization.count({ where: { platform: { isNot: null } } }),
];
`,

  "src/features/relation-bad/db.ts": `
import { db } from "@/lib/prisma";
export const scopes = {
  brand: (organizationId: string) => ({ brand: { organizationId } }),
  creator: (organizationId: string) => ({
    lineItems: { some: { creator: { organizationId } } },
  }),
};
export const prebuilt = () => {
  const where = { campaign: { status: "active" } };
  return db.payout.count({ where });
};
`,
  "src/features/relation-good/db.ts": `
import { db } from "@/lib/prisma";
declare const scope: { brandId: string; brand: { organizationId: string } };
export const foreignKey = (brandId: string, organizationId: string) =>
  db.campaign.count({ where: { brandId, brand: { organizationId } } });
export const quotedKey = (organizationId: string) =>
  db.campaign.count({ where: { "brandId": "b", brand: { organizationId } } });
export const keyList = (ids: string[], organizationId: string) =>
  db.deliverable.count({
    where: { lineItemId: { in: ids }, lineItem: { campaign: { brand: { organizationId } } } },
  });
export const byId = (id: string, organizationId: string) =>
  db.campaign.findFirst({ where: { id, brand: { organizationId } } });
export const otherKey = (creatorId: string) =>
  db.campaignLineItem.count({ where: { creatorId, campaign: { status: "active" } } });
export const spread = () =>
  db.campaign.count({ where: { ...scope, brand: { organizationId: "o" } } });
export const scalars = () =>
  db.campaign.count({ where: { status: { in: ["active"] }, brandName: { not: null } } });
export const toManyIsAKnownGap = () =>
  db.campaign.count({ where: { lineItems: { some: { creatorId: "c" } } } });
export const connect = (brandId: string) =>
  db.campaign.create({ data: { name: "n", brand: { connect: { id: brandId } } } });
export const select = () =>
  db.campaign.findFirst({ where: { id: "c" }, select: { brand: { select: { id: true } } } });
export const include = () =>
  db.campaign.findFirst({ where: { id: "c" }, include: { brand: { include: { organization: true } } } });
export const order = () =>
  db.campaign.findMany({ orderBy: { brand: { name: "asc" } }, take: 5 });
export const shape = { campaign: { select: { id: true } } };
export const orderList = () =>
  db.campaign.findMany({ orderBy: [{ brand: { name: "asc" } }, { createdAt: "desc" }], take: 5 });
export const rows = (brandId: string) =>
  db.campaign.createMany({ data: [{ name: "n", brand: { name: "b" } }] });
export const keyAboveOr = (brandId: string, name: string) =>
  db.invoice.count({ where: { brandId, OR: [{ stripeInvoiceNumber: name }, { campaign: { name } }] } });
export const keyAboveAnd = (brandId: string, organizationId: string) =>
  db.invoice.count({ where: { brandId, AND: [{ NOT: { brand: { organizationId } } }] } });
export const keyAboveNested = (ids: string[], organizationId: string) =>
  db.deliverable.count({
    where: {
      lineItemId: { in: ids },
      lineItem: { OR: [{ campaign: { brand: { organizationId } } }, { creator: { organizationId } }] },
    },
  });
export const equalsKey = (brandId: string, organizationId: string) =>
  db.campaign.count({ where: { brandId: { equals: brandId }, brand: { organizationId } } });
export const equalsShorthand = (equals: string, organizationId: string) =>
  db.campaign.count({ where: { brandId: { equals }, brand: { organizationId } } });
export const enumField = () => db.channel.count({ where: { platform: { in: ["a"] } } });
export const enumNot = () => db.channel.count({ where: { platform: { not: "a" } } });
export const insideIsNot = (id: string) =>
  db.campaign.count({ where: { id, brand: { isNot: { organization: { slug: "s" } } } } });
export const isNotAlone = () => ({ isNot: { brand: { organizationId: "o" } } });
`,
  "src/features/demo/relation-plain.ts": `
export const viewer = { user: { id: "u", name: "n" } };
export const row = { payout: { stripeTransferId: null } };
`,
  "src/app/demo-bad/page.tsx": `
export default function Page() {
  return <div>Campaigns</div>;
}
`,
  "src/app/demo-good/page.tsx": `
import { CampaignList } from "@/features/campaigns/components/campaign-list";
export default function Page() {
  return <CampaignList />;
}
`,
  "src/app/demo-good/layout.tsx": `
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
  "src/features/demo/components/card.tsx": `
export function Card() {
  return <div>Card</div>;
}
`,
  "src/features/demo/marker-bad.ts": `
import { asCents } from "@/lib/money";
declare const row: { amount: number };
declare const typed: number;
declare function total(): number;
export const literal = asCents(10_000);
export const sum = asCents(row.amount + row.amount);
export const call = asCents(total());
export const value = asCents(typed);
export const fallback = asCents(row.amount ?? 0);
`,
  "src/features/demo/marker-good.ts": `
import { asCents, sumCents } from "@/lib/money";
declare const row: { amount: number; lines: { amount: number }[] } | null;
export const field = asCents(row?.amount);
export const fallback = asCents(row?.amount) ?? sumCents();
export const indexed = asCents(row?.lines[0]?.amount);
`,
  "src/features/demo/marker.test.ts": `
import { asCents } from "@/lib/money";
export const literal = asCents(10_000);
`,
  "src/features/demo/promise-bad.ts": `
declare function charge(): Promise<string>;
declare function mirror(id: string): Promise<void>;
export async function settle() {
  charge();
  charge().then(mirror);
  if (charge()) return;
  [1, 2].forEach(async () => {
    await charge();
  });
}
`,
  "src/features/demo/promise-good.ts": `
declare function charge(): Promise<string>;
declare function mirror(id: string): Promise<void>;
export async function settle() {
  await mirror(await charge());
  void charge();
  await Promise.all([1, 2].map(() => charge()));
  return charge().then(mirror);
}
`,
  "src/features/demo/sdk-bad.ts": `
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
export async function settle(id: string) {
  stripe.transfers.create({ amount: 1, currency: "eur", destination: id }, { idempotencyKey: id });
  db.payout.update({ where: { id }, data: {} });
  db.payout.findMany({ take: 1 }).then(console.log);
  await db.$transaction(async (tx) => {
    tx.payout.update({ where: { id }, data: {} });
  });
}
`,
  "src/features/demo/sdk-good.ts": `
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
export async function settle(id: string) {
  await stripe.transfers.create({ amount: 1, currency: "eur", destination: id }, { idempotencyKey: id });
  void db.payout.update({ where: { id }, data: {} });
  const pending = db.payout.findMany({ take: 1 });
  await db.$transaction(async (tx) => {
    await tx.payout.update({ where: { id }, data: {} });
  });
  dbLabel.trim();
  return pending;
}
declare const dbLabel: string;
`,
  "src/features/demo/unused-bad.ts": `
export function label(name: string, locale: string) {
  return name;
}
`,
  "src/features/demo/unused-good.ts": `
export function label(name: string, _locale: string) {
  return name;
}
`,
};

type Diagnostic = {
  category: string;
  message: string;
  path: string;
  severity: string;
};

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

const suppressedRoutes = routeFiles(join(ROOT, "src", "app"))
  .map((path) => ({
    file: relative(ROOT, path),
    source: readFileSync(path, "utf8"),
  }))
  .filter(({ source }) => source.startsWith(ROUTE_SUPPRESSION));

let workdir = "";
let diagnostics: Diagnostic[] = [];

function messagesFor(file: string): string[] {
  return diagnostics
    .filter((diagnostic) => diagnostic.path === file)
    .map((diagnostic) =>
      diagnostic.category === "plugin"
        ? diagnostic.message
        : `${diagnostic.severity} ${diagnostic.category}`,
    );
}

function count(file: string, text: string): number {
  return messagesFor(file).filter((message) => message.includes(text)).length;
}

beforeAll(() => {
  workdir = mkdtempSync(join(tmpdir(), "lint-rules-"));
  cpSync(join(ROOT, "biome.json"), join(workdir, "biome.json"));
  cpSync(join(ROOT, "lint"), join(workdir, "lint"), {
    recursive: true,
    filter: (source) => !source.endsWith(".test.ts"),
  });
  const files: Record<string, string> = { ...FIXTURES };
  for (const { file, source } of suppressedRoutes) {
    files[file] = source.slice(source.indexOf("\n") + 1);
  }
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(workdir, file)), { recursive: true });
    writeFileSync(join(workdir, file), source);
  }
  const result = spawnSync(
    BIOME,
    [
      "lint",
      "--reporter=json",
      "--max-diagnostics=none",
      "--vcs-enabled=false",
      "src",
    ],
    { cwd: workdir, encoding: "utf8" },
  );
  const report = JSON.parse(result.stdout) as {
    diagnostics: {
      category: string;
      message: string;
      severity: string;
      location: { path: string };
    }[];
  };
  diagnostics = report.diagnostics.map((diagnostic) => ({
    category: diagnostic.category,
    message: diagnostic.message,
    path: diagnostic.location.path,
    severity: diagnostic.severity,
  }));
});

afterAll(() => {
  if (workdir) rmSync(workdir, { recursive: true, force: true });
});

describe("no-db-call-in-loop", () => {
  it("flags a database call per item in a loop or a map", () => {
    expect(count("src/features/demo/loop-bad.ts", LOOP)).toBe(2);
  });

  it("passes one query, a transaction, and a query in the loop header", () => {
    expect(count("src/features/demo/loop-good.ts", LOOP)).toBe(0);
  });
});

describe("no-unbounded-find-many", () => {
  it("flags a list without a top-level take", () => {
    expect(count("src/features/demo/find-bad.ts", LIMIT)).toBe(3);
  });

  it("passes a list with take", () => {
    expect(count("src/features/demo/find-good.ts", LIMIT)).toBe(0);
  });
});

describe("no-html-in-route-file", () => {
  it("flags a plain element in a route file", () => {
    expect(count("src/app/demo-bad/page.tsx", ROUTE)).toBe(1);
  });

  it("passes components, html and body, and markup outside route files", () => {
    expect(count("src/app/demo-good/page.tsx", ROUTE)).toBe(0);
    expect(count("src/app/demo-good/layout.tsx", ROUTE)).toBe(0);
    expect(count("src/features/demo/components/card.tsx", ROUTE)).toBe(0);
  });

  it("keeps a file suppression only while the file still breaks the rule", () => {
    expect(suppressedRoutes.length).toBeGreaterThan(0);
    const stale = suppressedRoutes
      .filter(({ file }) => count(file, ROUTE) === 0)
      .map(({ file }) => `${file}: remove its no-html-in-route-file line`);
    expect(stale).toEqual([]);
  });
});

describe("noUnusedFunctionParameters", () => {
  it("fails lint on an unused parameter and passes one prefixed with _", () => {
    expect(count("src/features/demo/unused-bad.ts", UNUSED)).toBe(1);
    expect(count("src/features/demo/unused-good.ts", UNUSED)).toBe(0);
  });
});

describe("cents-marker-reads-a-field", () => {
  it("flags the marker on a literal, a sum, a call result, a typed value and a fallback", () => {
    expect(count("src/features/demo/marker-bad.ts", MARKER)).toBe(5);
  });

  it("passes a field read, a fallback outside the marker, and a test file", () => {
    expect(count("src/features/demo/marker-good.ts", MARKER)).toBe(0);
    expect(count("src/features/demo/marker.test.ts", MARKER)).toBe(0);
  });
});

describe("promises", () => {
  it("fails lint on a promise nobody awaits and on a promise used as a value", () => {
    expect(count("src/features/demo/promise-bad.ts", FLOATING)).toBe(2);
    expect(count("src/features/demo/promise-bad.ts", MISUSED)).toBe(2);
  });

  it("passes an awaited, returned or voided promise", () => {
    expect(count("src/features/demo/promise-good.ts", FLOATING)).toBe(0);
    expect(count("src/features/demo/promise-good.ts", MISUSED)).toBe(0);
  });
});

describe("no-floating-sdk-call", () => {
  it("flags a database or Stripe call that nobody awaits", () => {
    expect(count("src/features/demo/sdk-bad.ts", SDK)).toBe(4);
  });

  it("passes an awaited, voided, stored or returned call", () => {
    expect(count("src/features/demo/sdk-good.ts", SDK)).toBe(0);
  });
});

describe("no-relation-filter-without-foreign-key", () => {
  it("flags each relation filter under a where with no id or foreign key beside it", () => {
    expect(count("src/features/demo/relation-bad.ts", RELATION)).toBe(15);
  });

  it("flags a relation filter in any object of a db.ts file", () => {
    expect(count("src/features/relation-bad/db.ts", RELATION)).toBe(3);
  });

  it("passes a relation filter beside an id, a foreign key or a spread, and objects that are no filter", () => {
    expect(count("src/features/relation-good/db.ts", RELATION)).toBe(0);
    expect(count("src/features/demo/relation-plain.ts", RELATION)).toBe(0);
  });

  it("names every to-one relation of the Prisma schema", () => {
    const schema = readFileSync(join(ROOT, "prisma", "schema.prisma"), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map(
      ([, name]) => name,
    );
    const relations = [
      ...new Set(
        [...schema.matchAll(/^[ \t]+(\w+)[ \t]+(\w+)\??(?=\s|$)/gm)]
          .filter(([, , type]) => models.includes(type))
          .map(([, name]) => name),
      ),
    ].sort();
    const lists = [
      ...readFileSync(RELATION_RULE, "utf8").matchAll(
        /\(\?:(brand\|(?:\w+\|)*\w+)\)/g,
      ),
    ].map(([, list]) => list.split("|").sort());
    expect(lists).toHaveLength(5);
    for (const list of lists) {
      expect(
        list,
        "Make each relation list in lint/no-relation-filter-without-foreign-key.grit name every to-one relation of prisma/schema.prisma.",
      ).toEqual(relations);
    }
  });
});

describe("biome.json", () => {
  it("names the schema of the installed Biome version", () => {
    const { version } = JSON.parse(
      readFileSync(
        join(ROOT, "node_modules", "@biomejs", "biome", "package.json"),
        "utf8",
      ),
    ) as { version: string };
    const { $schema } = JSON.parse(
      readFileSync(join(ROOT, "biome.json"), "utf8"),
    ) as { $schema: string };
    expect(
      $schema,
      "Run pnpm exec biome migrate --write to move biome.json to the installed Biome version.",
    ).toBe(`https://biomejs.dev/schemas/${version}/schema.json`);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const PLUGIN_SUPPRESSION = /biome-ignore lint\/plugin(\/[\w-]+)?:\s*(.*)$/;
const STRIPE_KEY_RULE = "/stripe-write-needs-idempotency-key";
const STRIPE_CALL = /\b(?:stripe|client)(?:\s*\??\.\s*\w+){2,}\s*\(/;

describe("stripe-write-needs-idempotency-key suppressions", () => {
  it('no Stripe write keeps a suppression that says only "existing case"', () => {
    const suppressions = sourceFiles(join(ROOT, "src")).flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, index, lines) => {
          const match = PLUGIN_SUPPRESSION.exec(line);
          if (!match) return [];
          const [, rule, reason] = match;
          const code = lines
            .slice(index + 1)
            .find((next) => !/^\s*(\/\/|:\s*\/\/)/.test(next));
          return [
            {
              at: `${relative(ROOT, path)}:${index + 1}`,
              rule: rule ?? "",
              reason,
              stripeCall: STRIPE_CALL.test(code ?? ""),
            },
          ];
        }),
    );
    const stripeKeys = suppressions.filter(
      ({ rule }) => rule === STRIPE_KEY_RULE,
    );
    const why = (reason: string) =>
      reason.replace(/,?\s*see #1065\s*$/, "").trim();

    expect(stripeKeys.length).toBeGreaterThan(0);
    expect(
      suppressions.filter(({ rule, stripeCall }) => rule === "" && stripeCall),
    ).toEqual([]);
    expect(
      stripeKeys.filter(
        ({ reason }) =>
          !reason.includes("#1065") ||
          /existing case/i.test(reason) ||
          why(reason).split(/\s+/).length < 4,
      ),
    ).toEqual([]);
  });
});
