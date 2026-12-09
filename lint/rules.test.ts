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
