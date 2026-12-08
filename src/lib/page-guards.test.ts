import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseSync } from "vite";
import { describe, expect, it } from "vitest";

const APP_DIR = join(process.cwd(), "src/app");

const AREA_GUARDS: Record<string, string> = {
  admin: "requireAdmin",
  brand: "requireBrand",
  creator: "requireCreator",
};

const OPEN_PAGES = [
  "(auth)/forgot-password/page.tsx",
  "(auth)/invitation-expired/page.tsx",
  "(auth)/login/page.tsx",
  "(auth)/reset-password/page.tsx",
  "(auth)/set-password/page.tsx",
  "page.tsx",
];

const GUARD_MODULES: Record<string, string> = {
  requireAdmin: "@/lib/auth-helpers",
  requireBrand: "@/lib/auth-helpers",
  requireCreator: "@/lib/auth-helpers",
  requireRecord: "@/lib/require-record",
};

const GUARDED_BY: Record<string, string> = { requireRecord: "requireAdmin" };

type Node = { type: string; [key: string]: unknown };
type Files = Record<string, string>;

function parse(file: string, source: string): Node[] {
  return (parseSync(file, source).program as unknown as { body: Node[] }).body;
}

function name(node: unknown): string {
  return (node as { name?: string } | null)?.name ?? "";
}

function importedGuards(body: Node[]): Map<string, string> {
  const guards = new Map<string, string>();
  for (const node of body) {
    if (node.type !== "ImportDeclaration") continue;
    const from = (node.source as { value: string }).value;
    for (const specifier of node.specifiers as Node[]) {
      const imported = name(specifier.imported);
      if (GUARD_MODULES[imported] === from) {
        guards.set(name(specifier.local), GUARDED_BY[imported] ?? imported);
      }
    }
  }
  return guards;
}

function defaultExport(body: Node[]): Node | undefined {
  const exported = body.find((n) => n.type === "ExportDefaultDeclaration")
    ?.declaration as Node | undefined;
  if (exported?.type !== "Identifier") return exported;
  for (const node of body) {
    if (
      node.type === "FunctionDeclaration" &&
      name(node.id) === name(exported)
    ) {
      return node;
    }
    if (node.type !== "VariableDeclaration") continue;
    for (const declarator of node.declarations as Node[]) {
      if (name(declarator.id) === name(exported)) {
        return declarator.init as Node;
      }
    }
  }
}

function awaitedCalls(statement: Node): Node[] {
  const expressions =
    statement.type === "VariableDeclaration"
      ? (statement.declarations as Node[]).map((d) => d.init as Node | null)
      : statement.type === "ExpressionStatement"
        ? [statement.expression as Node]
        : [];
  return expressions.flatMap((expression) => {
    if (expression?.type !== "AwaitExpression") return [];
    const call = expression.argument as Node;
    if (call.type !== "CallExpression") return [];
    const callee = call.callee as Node;
    const [first] = call.arguments as Node[];
    if (
      name(callee.object) === "Promise" &&
      name(callee.property) === "all" &&
      first?.type === "ArrayExpression"
    ) {
      return (first.elements as Node[]).filter(
        (element) => element?.type === "CallExpression",
      );
    }
    return [call];
  });
}

function callsGuard(file: string, source: string, guard: string): boolean {
  const body = parse(file, source);
  const component = defaultExport(body);
  const block = component?.body as Node | undefined;
  if (block?.type !== "BlockStatement") return false;
  const guards = importedGuards(body);
  const statements = block.body as Node[];
  const branch = statements.findIndex(
    (s) => !["VariableDeclaration", "ExpressionStatement"].includes(s.type),
  );
  return statements
    .slice(0, branch === -1 ? undefined : branch)
    .flatMap(awaitedCalls)
    .some((call) => guards.get(name(call.callee)) === guard);
}

function loadsNothing(file: string, source: string): boolean {
  return parse(file, source)
    .filter((node) => node.type === "ImportDeclaration")
    .every(
      (node) => (node.source as { value: string }).value === "next/navigation",
    );
}

function areaOf(page: string): string | undefined {
  return page.split("/").find((segment) => !segment.startsWith("("));
}

function unguardedPages(files: Files): string[] {
  return Object.keys(files)
    .filter((file) => /(^|\/)page\.[jt]sx?$/.test(file))
    .flatMap((page) => {
      const area = areaOf(page) ?? "";
      const guard = AREA_GUARDS[area];
      if (!guard) {
        return OPEN_PAGES.includes(page)
          ? []
          : [
              `${page} is outside admin, brand and creator. Move it into one of them, or add it to OPEN_PAGES if it needs no role.`,
            ];
      }
      if (callsGuard(page, files[page], guard)) return [];
      const segments = page.split("/").slice(0, -1);
      const behindLayout = segments.some((_, index) => {
        const layout = `${segments.slice(0, index + 1).join("/")}/layout.tsx`;
        return layout in files && callsGuard(layout, files[layout], guard);
      });
      if (behindLayout && loadsNothing(page, files[page])) return [];
      return [
        `${page} does not call ${guard}(). Add \`await ${guard}()\` from @/lib/auth-helpers to its default export, before any branch, try or return. A layout guard covers only a page that imports nothing but next/navigation, because Next.js does not run a layout again on client navigation.`,
      ];
    });
}

function appFiles(): Files {
  return Object.fromEntries(
    readdirSync(APP_DIR, { recursive: true, encoding: "utf8" })
      .filter((file) => /(^|[\\/])(page|layout)\.[jt]sx?$/.test(file))
      .map((file) => [
        relative(APP_DIR, join(APP_DIR, file)).split(sep).join("/"),
        readFileSync(join(APP_DIR, file), "utf8"),
      ]),
  );
}

const guarded = (guard: string, from = "@/lib/auth-helpers") => `
  import { ${guard} } from "${from}";
  export default async function Page() { await ${guard}(); return <div />; }
`;

const unguarded = `
  import { db } from "@/lib/prisma";
  export default async function Page() { await db.brand.findMany(); return <div />; }
`;

describe("page role guards", () => {
  it("guards every page of the app", () => {
    const files = appFiles();
    expect(Object.keys(files).length).toBeGreaterThan(30);
    expect(unguardedPages(files)).toEqual([]);
  });

  it("lists only open pages that exist", () => {
    expect(Object.keys(appFiles())).toEqual(expect.arrayContaining(OPEN_PAGES));
  });

  it.each([
    ["admin/x/page.tsx", "requireAdmin"],
    ["brand/x/page.tsx", "requireBrand"],
    ["(creator-onboarding)/creator/x/page.tsx", "requireCreator"],
  ])("fails %s without %s", (page, guard) => {
    expect(unguardedPages({ [page]: unguarded })).toEqual([
      expect.stringContaining(`await ${guard}()`),
    ]);
    expect(unguardedPages({ [page]: guarded(guard) })).toEqual([]);
  });

  it.each([
    ["another area's guard", guarded("requireBrand")],
    ["a local look-alike", guarded("requireAdmin", "./local")],
    [
      "a guard only in generateMetadata",
      `import { requireAdmin } from "@/lib/auth-helpers";
       export async function generateMetadata() { await requireAdmin(); }
       export default function Page() { return <div />; }`,
    ],
    [
      "a guard without await",
      `import { requireAdmin } from "@/lib/auth-helpers";
       export default function Page() { requireAdmin(); return <div />; }`,
    ],
    [
      "a guard behind a condition",
      `import { requireAdmin } from "@/lib/auth-helpers";
       export default async function Page({ preview }) {
         if (preview) { await requireAdmin(); }
         return <div />;
       }`,
    ],
    [
      "a guard in a try",
      `import { requireAdmin } from "@/lib/auth-helpers";
       export default async function Page() {
         try { await requireAdmin(); } catch {}
         return <div />;
       }`,
    ],
    [
      "a guard after an early return",
      `import { requireAdmin } from "@/lib/auth-helpers";
       export default async function Page({ preview }) {
         if (preview) return <div />;
         await requireAdmin();
         return <div />;
       }`,
    ],
    [
      "a guard in a comment",
      `export default function Page() { /* await requireAdmin() */ return <div />; }`,
    ],
  ])("does not accept %s", (_, source) => {
    expect(unguardedPages({ "admin/page.tsx": source })).toHaveLength(1);
  });

  it("accepts requireRecord and a guard inside Promise.all", () => {
    expect(
      unguardedPages({
        "admin/a/page.tsx": guarded("requireRecord", "@/lib/require-record"),
        "admin/b/page.tsx": `import { requireAdmin } from "@/lib/auth-helpers";
          async function Page() { const [a] = await Promise.all([requireAdmin()]); return a; }
          export default Page;`,
      }),
    ).toEqual([]);
  });

  it("accepts a layout guard only for a page that loads nothing", () => {
    const layout = { "admin/layout.tsx": guarded("requireAdmin") };
    const redirectOnly = `import { redirect } from "next/navigation";
      export default function Page() { redirect("/admin"); }`;
    expect(
      unguardedPages({ ...layout, "admin/x/page.tsx": redirectOnly }),
    ).toEqual([]);
    expect(unguardedPages({ "admin/x/page.tsx": redirectOnly })).toHaveLength(
      1,
    );
    expect(
      unguardedPages({ ...layout, "admin/x/page.tsx": unguarded }),
    ).toHaveLength(1);
  });

  it("fails a new page outside the three areas", () => {
    expect(unguardedPages({ "reports/page.tsx": unguarded })).toEqual([
      expect.stringContaining("OPEN_PAGES"),
    ]);
  });
});
