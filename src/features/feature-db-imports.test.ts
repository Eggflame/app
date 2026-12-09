import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const FEATURES_DIR = __dirname;
const ROOT = join(FEATURES_DIR, "..", "..");

const ALLOWED_DB_IMPORTS: Record<string, string[]> = {
  "src/features/auth/actions/admin-update-user.ts": ["@/features/admins/db"],
  "src/features/brand-app/actions/update-billing-info.ts": [
    "@/features/brands/db",
  ],
  "src/features/brands/actions/admin-create-brand.ts": ["@/features/admins/db"],
  "src/features/campaigns/actions/admin-campaign.ts": [
    "@/features/brands/db",
    "@/features/creators/db",
    "@/features/invoices/db",
    "@/features/payouts/db",
  ],
  "src/features/campaigns/activate.ts": [
    "@/features/deliverables/db",
    "@/features/invoices/db",
    "@/features/payouts/db",
  ],
  "src/features/campaigns/cancel.ts": [
    "@/features/invoices/db",
    "@/features/payouts/db",
  ],
  "src/features/campaigns/draft-invoice.ts": ["@/features/invoices/db"],
  "src/features/campaigns/reconcile.ts": ["@/features/invoices/db"],
  "src/features/campaigns/replacement-invoice.ts": [
    "@/features/invoices/db",
    "@/features/payouts/db",
  ],
  "src/features/campaigns/void-revert.ts": ["@/features/payouts/db"],
  "src/features/creator-app/actions/connect-stripe.ts": [
    "@/features/creators/db",
  ],
  "src/features/creator-app/actions/update-channels.ts": [
    "@/features/creators/db",
  ],
  "src/features/creator-app/actions/update-country.ts": [
    "@/features/creators/db",
  ],
  "src/features/creator-app/actions/update-creator-name.ts": [
    "@/features/admins/db",
  ],
  "src/features/creators/actions/admin-add-creator.ts": [
    "@/features/admins/db",
  ],
  "src/features/invoices/actions/admin-retry-campaign-invoice.ts": [
    "@/features/campaigns/db",
  ],
  "src/features/invoices/actions/admin-void-invoice.ts": [
    "@/features/payouts/db",
  ],
  "src/features/notifications/admin.ts": ["@/features/platform/db"],
  "src/features/payouts/db.ts": ["@/features/campaigns/db"],
  "src/features/payouts/release-payout.ts": [
    "@/features/deliverables/db",
    "@/features/invoices/db",
    "@/features/self-billed-invoices/db",
  ],
  "src/features/payouts/settlement.ts": [
    "@/features/campaigns/db",
    "@/features/invoices/db",
  ],
  "src/features/self-billed-invoices/actions/admin-retry.ts": [
    "@/features/payouts/db",
  ],
  "src/features/self-billed-invoices/issue-for-payout.ts": [
    "@/features/payouts/db",
    "@/features/platform/db",
  ],
  "src/features/team/actions/invite-teammate.ts": ["@/features/auth/db"],
};

const RUNTIME_IMPORT = [
  /^\s*import\s+(?!type\b)[^;]*?from\s+["'](@\/features\/[^"']+)["']/gm,
  /^\s*export\s+(?!type\b)[^;]*?from\s+["'](@\/features\/[^"']+)["']/gm,
  /\bimport\(\s*["'](@\/features\/[^"']+)["']\s*\)/g,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.tsx?$/.test(entry.name)) return [];
    if (/\.test\.tsx?$/.test(entry.name)) return [];
    return [path];
  });
}

function featureOf(file: string): string {
  return file.split("/")[2];
}

function foreignDbImports(file: string, source: string): string[] {
  const own = featureOf(file);
  return RUNTIME_IMPORT.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[1]),
  ).filter((target) => {
    const parts = target.split("/");
    return parts[2] !== own && parts.at(-1) === "db";
  });
}

describe("a feature reads another feature's data through that feature's API (allowlist: #891)", () => {
  const files = sourceFiles(FEATURES_DIR).map((path) => ({
    file: relative(ROOT, path),
    source: readFileSync(path, "utf8"),
  }));

  it("finds the feature files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("flags a runtime import of another feature's db module", () => {
    const source = [
      'import { getPayout } from "@/features/payouts/db";',
      'import type { Payout } from "@/features/payouts/db";',
      'import { getCampaign } from "@/features/campaigns/db";',
      'import { payoutStatus } from "@/features/payouts/status";',
      "import {\n  getBrand,\n} from '@/features/brands/db';",
      'const lazy = await import("@/features/brand-app/campaign/db");',
    ].join("\n");
    expect(
      foreignDbImports("src/features/campaigns/actions/x.ts", source),
    ).toEqual([
      "@/features/payouts/db",
      "@/features/brands/db",
      "@/features/brand-app/campaign/db",
    ]);
  });

  it("allows only the listed imports of another feature's db", () => {
    const violations = files.flatMap(({ file, source }) =>
      foreignDbImports(file, source)
        .filter((target) => !ALLOWED_DB_IMPORTS[file]?.includes(target))
        .map(
          (target) =>
            `${file} imports ${target}. Call a function that the other feature exports outside its db.ts, or move the query into this feature's db.ts.`,
        ),
    );
    expect(violations).toEqual([]);
  });

  it("lists only exceptions that are still used", () => {
    for (const [file, targets] of Object.entries(ALLOWED_DB_IMPORTS)) {
      const entry = files.find((candidate) => candidate.file === file);
      expect(entry, `${file} exists`).toBeDefined();
      const used = foreignDbImports(file, entry?.source ?? "");
      for (const target of targets) {
        expect(
          used,
          `${file} no longer imports ${target}: remove it from ALLOWED_DB_IMPORTS`,
        ).toContain(target);
      }
    }
  });
});
