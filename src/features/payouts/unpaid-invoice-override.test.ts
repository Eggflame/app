import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = join(process.cwd(), "src");

const ALLOWED = [
  "features/payouts/actions/admin-release-single-payout.ts",
  "features/payouts/components/admin/release-anyway-dialog.tsx",
  "features/payouts/release-payout.ts",
  "features/payouts/schema.ts",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
      return [];
    }
    return [path];
  });
}

describe("the unpaid-invoice override", () => {
  it("is passed only by the confirmed single release", () => {
    const users = sourceFiles(SRC_DIR)
      .filter((path) =>
        readFileSync(path, "utf8").includes("allowUnpaidInvoice"),
      )
      .map((path) => relative(SRC_DIR, path))
      .sort();

    expect(users).toEqual(ALLOWED);
  });
});
