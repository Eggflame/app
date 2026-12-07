import { describe, expect, it } from "vitest";
import {
  CANON_EXCEPTIONS,
  CANON_RULES,
  scanForViolations,
  violationsByFile,
} from "./component-canon";

function rule(id: string) {
  const found = CANON_RULES.find((r) => r.id === id);
  if (!found) throw new Error(`no rule registered with id "${id}"`);
  return found;
}

describe("raw-status-badge", () => {
  const check = rule("raw-status-badge").check;

  it("flags a raw Badge carrying a status color", () => {
    expect(check('<Badge variant="done">Active</Badge>')).toBe(true);
    expect(check('<Badge variant="late">Overdue</Badge>')).toBe(true);
  });

  it("passes canonical StatusBadge usage", () => {
    expect(check('<StatusBadge status="active" />')).toBe(false);
  });

  it("does not flag a plain type pill", () => {
    expect(check('<Badge variant="secondary">Creator</Badge>')).toBe(false);
  });
});

describe("dot-plus-text-status", () => {
  const check = rule("dot-plus-text-status").check;

  it("flags a hand-assembled dot plus humanized status text", () => {
    const snippet = `
      <span className={cn("size-1.5 rounded-full", dot)} />
      {status.replace(/_/g, " ")}
    `;
    expect(check(snippet)).toBe(true);
  });

  it("passes canonical StatusBadge usage", () => {
    expect(check("<StatusBadge status={status} />")).toBe(false);
  });

  it("does not flag an unrelated dot indicator", () => {
    const snippet = `
      <span className={cn("size-2 rounded-full", tone === "success" && "bg-success")} />
    `;
    expect(check(snippet)).toBe(false);
  });

  it("does not flag an avatar dot and an unrelated slug humanizer coexisting in one file", () => {
    const snippet = `
      <span className={cn("size-2 rounded-full", online && "bg-success")} />
      const label = code.replace(/_/g, " ").toUpperCase();
    `;
    expect(check(snippet)).toBe(false);
  });
});

describe("native-date-input", () => {
  const check = rule("native-date-input").check;

  it("flags a browser-styled date input", () => {
    expect(check('<Input id="deadline" type="date" {...field} />')).toBe(true);
  });

  it("passes canonical DatePicker usage", () => {
    expect(check('<DatePicker id="deadline" value={field.value} />')).toBe(
      false,
    );
  });
});

describe("hand-rolled-empty-state", () => {
  const check = rule("hand-rolled-empty-state").check;

  it("flags a hand-rolled bordered empty box", () => {
    const snippet =
      '<div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No data</div>';
    expect(check(snippet)).toBe(true);
  });

  it("flags a hand-rolled empty box with no border, sitting inside a bordered wrapper", () => {
    const snippet =
      '<p className="px-4 py-8 text-center text-sm text-muted-foreground">No deliverables match this filter.</p>';
    expect(check(snippet)).toBe(true);
  });

  it("passes canonical EmptyState usage", () => {
    expect(
      check('<EmptyState variant="panel" icon={Inbox} title="No data yet" />'),
    ).toBe(false);
  });

  it("does not flag an unrelated bordered box", () => {
    expect(
      check('<div className="rounded-lg border p-4">{children}</div>'),
    ).toBe(false);
  });

  it("does not flag a py-8 text-center row that is not muted empty-state copy", () => {
    expect(
      check(
        '<div className="flex items-center justify-center py-8 text-center font-semibold">Page 2 of 5</div>',
      ),
    ).toBe(false);
  });
});

describe("adhoc-currency-in-columns", () => {
  const check = rule("adhoc-currency-in-columns").check;

  it("flags formatCurrency called directly inside a column definition", () => {
    const snippet = `
      export const columns: ColumnDef<Row>[] = [
        {
          id: "amount",
          cell: ({ row }) => <div>{formatCurrency(row.original.amountCents, row.original.currency)}</div>,
        },
      ];
    `;
    expect(check(snippet)).toBe(true);
  });

  it("passes canonical MoneyCell usage", () => {
    const snippet = `
      export const columns: ColumnDef<Row>[] = [
        {
          id: "amount",
          cell: ({ row }) => <MoneyCell amountCents={row.original.amountCents} currency={row.original.currency} />,
        },
      ];
    `;
    expect(check(snippet)).toBe(false);
  });

  it("does not flag formatCurrency outside a column definition", () => {
    expect(check("const label = formatCurrency(amountCents, currency);")).toBe(
      false,
    );
  });
});

describe("adhoc-date-in-columns", () => {
  const check = rule("adhoc-date-in-columns").check;

  it("flags formatDate called directly inside a column definition", () => {
    const snippet = `
      export const columns: ColumnDef<Row>[] = [
        {
          id: "createdAt",
          cell: ({ row }) => <div>{formatDate(row.original.createdAt)}</div>,
        },
      ];
    `;
    expect(check(snippet)).toBe(true);
  });

  it("passes canonical DateCell usage", () => {
    const snippet = `
      export const columns: ColumnDef<Row>[] = [
        {
          id: "createdAt",
          cell: ({ row }) => <DateCell date={row.original.createdAt} />,
        },
      ];
    `;
    expect(check(snippet)).toBe(false);
  });

  it("does not flag formatDate outside a column definition", () => {
    expect(check("const label = formatDate(createdAt);")).toBe(false);
  });
});

describe("hand-rolled-name-cell", () => {
  const check = rule("hand-rolled-name-cell").check;

  it("flags a bare name in a column cell", () => {
    const snippet = `
      const columns: ColumnDef<Row>[] = [
        { cell: ({ row }) => <div className="font-medium">{row.original.name}</div> },
      ];
    `;
    expect(check(snippet)).toBe(true);
  });

  it("flags a bare related name with no class", () => {
    const snippet = `
      const columns: ColumnDef<Row>[] = [
        { cell: ({ row }) => <div>{row.original.creator?.name ?? <Placeholder />}</div> },
      ];
    `;
    expect(check(snippet)).toBe(true);
  });

  it("passes the shared cells", () => {
    const snippet = `
      const columns: ColumnDef<Row>[] = [
        { cell: ({ row }) => <IdentityCell primary={row.original.name} /> },
        { cell: ({ row }) => <TextCell>{row.original.brandName}</TextCell> },
      ];
    `;
    expect(check(snippet)).toBe(false);
  });

  it("ignores files that are not column definitions", () => {
    expect(
      check('<div className="font-medium">{row.original.name}</div>'),
    ).toBe(false);
  });
});

describe("em-dash-placeholder", () => {
  const check = rule("em-dash-placeholder").check;

  it("flags a nullish/or fallback to a literal em dash", () => {
    expect(check('const name = creator?.name ?? "—";')).toBe(true);
    expect(check('const name = creator?.name || "—";')).toBe(true);
  });

  it("flags a bare em dash as JSX text content", () => {
    expect(check('<span className="text-muted-foreground">—</span>')).toBe(
      true,
    );
  });

  it("passes canonical Placeholder usage", () => {
    expect(check('<Placeholder tone="muted" />')).toBe(false);
  });

  it("does not flag em dash prose copy that is not a placeholder fallback", () => {
    expect(
      check(
        '"Pick a brand first — currency and tax come from the brand record."',
      ),
    ).toBe(false);
  });
});

describe("component canon structural scan", () => {
  it("only flags files on the exception list, and only for the rules recorded there", () => {
    const actual = violationsByFile(scanForViolations());
    const expected: Record<string, string[]> = {};
    for (const [file, ruleIds] of Object.entries(CANON_EXCEPTIONS)) {
      expected[file] = [...ruleIds].sort();
    }
    expect(actual).toEqual(expected);
  });

  it("every exception references a real rule id", () => {
    const knownIds = new Set(CANON_RULES.map((r) => r.id));
    for (const ruleIds of Object.values(CANON_EXCEPTIONS)) {
      for (const id of ruleIds) {
        expect(knownIds.has(id)).toBe(true);
      }
    }
  });
});
