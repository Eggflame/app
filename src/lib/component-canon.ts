import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SRC_DIR = join(process.cwd(), "src");

// The em dash character is banned everywhere in this codebase (see
// CLAUDE.md), but it is also this rule's detection target: a literal em
// dash used as a stand-in for a missing value, instead of `Placeholder`'s
// en dash. It has to appear here to be matched, that is intentional.
const EM_DASH = "—";

export interface CanonComponent {
  name: string;
  importPath: string;
  /** Path relative to src/. Its own source is exempt from every rule below,
   * it is the reference implementation, not an offender. */
  sourceFile: string;
}

export const CANON_COMPONENTS: CanonComponent[] = [
  {
    name: "StatusBadge",
    importPath: "@/components/shared/status-badge",
    sourceFile: "components/shared/status-badge.tsx",
  },
  {
    name: "InlineEditPopover",
    importPath: "@/components/shared/inline-edit-popover",
    sourceFile: "components/shared/inline-edit-popover.tsx",
  },
  {
    name: "Placeholder",
    importPath: "@/components/shared/placeholder",
    sourceFile: "components/shared/placeholder.tsx",
  },
  {
    name: "MoneyCell",
    importPath: "@/components/shared/money-cell",
    sourceFile: "components/shared/money-cell.tsx",
  },
  {
    name: "DateCell",
    importPath: "@/components/shared/date-cell",
    sourceFile: "components/shared/date-cell.tsx",
  },
  {
    name: "MetricChip",
    importPath: "@/components/shared/metric-chip",
    sourceFile: "components/shared/metric-chip.tsx",
  },
  {
    name: "EmptyState",
    importPath: "@/components/shared/empty-state",
    sourceFile: "components/shared/empty-state.tsx",
  },
  {
    name: "EntityHeader",
    importPath: "@/components/shared/admin/shared/entity-header",
    sourceFile: "components/shared/admin/shared/entity-header.tsx",
  },
  {
    name: "StickyFooter",
    importPath: "@/components/ui/sticky-footer",
    sourceFile: "components/ui/sticky-footer.tsx",
  },
  {
    name: "Motion primitives (EnterExit, StatusFlip)",
    importPath: "@/components/shared/motion",
    sourceFile: "components/shared/motion.tsx",
  },
];

export interface CanonRule {
  id: string;
  label: string;
  /** The canon component this rule protects, by name in CANON_COMPONENTS. */
  replaces: string;
  check: (source: string) => boolean;
}

export const CANON_RULES: CanonRule[] = [
  {
    id: "raw-status-badge",
    label: "raw Badge with a status-color variant instead of StatusBadge",
    replaces: "StatusBadge",
    // The variant alternation must track STATUS_VISUALS' variant set in
    // src/components/shared/status-badge-variants.ts, not the full Badge
    // variant list: secondary/outline are legitimate for non-status pills.
    check: (source) =>
      /<Badge\b[^>]*?variant="(success|warning|info|destructive-filled)"/.test(
        source,
      ),
  },
  {
    id: "dot-plus-text-status",
    label:
      "hand-assembled status dot plus humanized status text instead of StatusBadge",
    replaces: "StatusBadge",
    check: (source) =>
      source
        .split("\n")
        .some((line) => /\.replace\(\/_\/g/.test(line) && /status/i.test(line)),
  },
  {
    id: "hand-rolled-empty-state",
    label: "hand-rolled empty box instead of EmptyState",
    replaces: "EmptyState",
    check: (source) =>
      /className="(?=[^"]*\bpy-8\b)(?=[^"]*\btext-center\b)(?=[^"]*\btext-muted-foreground\b)[^"]*"/.test(
        source,
      ),
  },
  {
    id: "adhoc-currency-in-columns",
    label:
      "formatCurrency called directly in a table column cell instead of MoneyCell",
    replaces: "MoneyCell",
    check: (source) =>
      /\bColumnDef\b/.test(source) && /\bformatCurrency\(/.test(source),
  },
  {
    id: "adhoc-date-in-columns",
    label:
      "formatDate called directly in a table column cell instead of DateCell",
    replaces: "DateCell",
    check: (source) =>
      /\bColumnDef\b/.test(source) && /\bformatDate\(/.test(source),
  },
  {
    id: "em-dash-placeholder",
    label:
      "hand-typed em dash used as a missing-value placeholder instead of Placeholder",
    replaces: "Placeholder",
    check: (source) =>
      new RegExp(`(\\?\\?|\\|\\|)\\s*"${EM_DASH}"`).test(source) ||
      new RegExp(`>\\s*${EM_DASH}\\s*<`).test(source),
  },
];

// Files not yet migrated onto the canon (page-sweep territory). Each entry
// lists the rule ids it still trips. A page sweep clears its file's entry
// entirely once the checklist passes; do not add new entries here for code
// written after the canon landed.
export const CANON_EXCEPTIONS: Record<string, string[]> = {
  "app/admin/payouts/[id]/page.tsx": ["em-dash-placeholder"],
  "features/admins/components/people-columns.tsx": ["adhoc-date-in-columns"],
  "features/brands/components/admin/brands-data-table.tsx": [
    "adhoc-currency-in-columns",
    "adhoc-date-in-columns",
  ],
  "features/campaigns/components/admin/campaign-create-page.tsx": [
    "em-dash-placeholder",
  ],
  "features/campaigns/components/admin/campaign-line-items-table.tsx": [
    "em-dash-placeholder",
  ],
  "features/campaigns/components/admin/campaign-settlement/settlement-table.tsx":
    ["hand-rolled-empty-state"],
  "features/campaigns/components/admin/campaigns-sub-columns.tsx": [
    "em-dash-placeholder",
    "adhoc-date-in-columns",
  ],
  "features/campaigns/components/admin/columns.tsx": ["adhoc-date-in-columns"],
  "features/creators/components/admin/creators-data-table.tsx": [
    "adhoc-date-in-columns",
  ],
  "features/invoices/components/admin/columns.tsx": [
    "adhoc-currency-in-columns",
    "adhoc-date-in-columns",
  ],
  "features/notifications/components/notification-bell-popover.tsx": [
    "hand-rolled-empty-state",
  ],
  "features/notifications/components/notifications-list.tsx": [
    "hand-rolled-empty-state",
  ],
  "features/payouts/components/admin/payout-detail-body.tsx": [
    "em-dash-placeholder",
  ],
  "features/platform/components/members-columns.tsx": [
    "raw-status-badge",
    "adhoc-date-in-columns",
  ],
};

/** This module's own path, relative to src/. Its regex literals contain the
 * detection targets as text, scanning it would flag itself. */
const SELF = "lib/component-canon.ts";

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    if (!/\.(ts|tsx)$/.test(entry.name)) return [];
    if (entry.name.endsWith(".test.ts") || entry.name.endsWith(".test.tsx"))
      return [];
    return [full];
  });
}

export function canonSourceFiles(): Set<string> {
  return new Set(CANON_COMPONENTS.map((c) => c.sourceFile));
}

export interface CanonViolation {
  file: string;
  ruleId: string;
}

export function scanForViolations(): CanonViolation[] {
  const exempt = canonSourceFiles();
  const violations: CanonViolation[] = [];

  for (const absolute of walk(SRC_DIR)) {
    const file = relative(SRC_DIR, absolute).split(sep).join("/");
    if (file === SELF || exempt.has(file)) continue;

    const source = readFileSync(absolute, "utf8");
    for (const rule of CANON_RULES) {
      if (rule.check(source)) violations.push({ file, ruleId: rule.id });
    }
  }

  return violations;
}

export function violationsByFile(
  violations: CanonViolation[],
): Record<string, string[]> {
  const byFile: Record<string, string[]> = {};
  for (const { file, ruleId } of violations) {
    byFile[file] ??= [];
    byFile[file].push(ruleId);
  }
  for (const file of Object.keys(byFile)) {
    byFile[file].sort();
  }
  return byFile;
}
