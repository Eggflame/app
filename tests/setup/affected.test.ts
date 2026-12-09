import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AREAS, CORE_SPECS, scopeOf, specsFor } from "./affected";
import { onlySpecs } from "./shards";

const PLAIN = "export const Bell = () => <span>Notifications</span>;";

describe("scopeOf", () => {
  it.each([
    ["a money feature", ["src/features/invoices/components/invoice-table.tsx"]],
    ["a payouts page", ["src/app/admin/payouts/page.tsx"]],
    ["settings", ["src/app/admin/settings/page.tsx"]],
    ["auth", ["src/features/auth/actions/sign-in.ts"]],
    ["a feature's server code", ["src/features/campaigns/db.ts"]],
    ["a shared library", ["src/lib/money.ts"]],
    ["a shared component", ["src/components/ui/button.tsx"]],
    ["the schema", ["prisma/schema.prisma"]],
    ["dependencies", ["package.json", "pnpm-lock.yaml"]],
    ["a workflow", [".github/workflows/devserver.yaml"]],
    ["the e2e setup", ["tests/setup/sandbox.ts"]],
    ["the integration setup", ["tests/integration/setup.ts"]],
    ["the integration global setup", ["tests/integration/global-setup.ts"]],
    ["an integration helper", ["tests/integration/stripe.ts"]],
    ["an integration test", ["tests/integration/team/x.integration.test.ts"]],
    ["a fake", ["tests/fakes/stripe/invoices.ts"]],
    ["the seeds", ["tests/helpers/seed.ts"]],
    ["an index script", ["src/scripts/create-payout-transfer-index.ts"]],
    ["a root layout", ["src/app/admin/layout.tsx"]],
    ["a page, which checks auth", ["src/app/admin/campaigns/page.tsx"]],
    [
      "one isolated file next to a money file",
      [
        "src/features/campaigns/components/a.tsx",
        "src/features/payouts/stripe.ts",
      ],
    ],
  ])("runs everything for %s", (_name, files) => {
    expect(scopeOf(files, () => PLAIN)).toEqual({ full: true });
  });

  it.each([
    ["toCents(amount)"],
    ["await stripe.payouts.create()"],
    ["const brand = await requireBrand()"],
    ["<PayoutButton />"],
    ["campaign settlement"],
  ])("runs everything for a component that names %s", (source) => {
    expect(
      scopeOf(["src/features/campaigns/components/a.tsx"], () => source),
    ).toEqual({ full: true });
  });

  it("runs everything for a deleted component", () => {
    expect(
      scopeOf(["src/features/campaigns/components/a.tsx"], () => undefined),
    ).toEqual({ full: true });
  });

  it("narrows UI areas and keeps changed tests", () => {
    expect(
      scopeOf(
        [
          "src/features/campaigns/components/admin/list.tsx",
          "src/features/notifications/components/bell.tsx",
          "src/features/campaigns/components/admin/table.test.tsx",
          "tests/e2e/campaigns.spec.ts",
          "docs/roadmap.md",
        ],
        () => PLAIN,
      ),
    ).toEqual({
      full: false,
      areas: ["campaigns", "notifications"],
      specs: ["tests/e2e/campaigns.spec.ts"],
      units: [
        "src/features/campaigns/components/admin/list.tsx",
        "src/features/notifications/components/bell.tsx",
        "src/features/campaigns/components/admin/table.test.tsx",
      ],
    });
  });
});

it.each(CORE_SPECS)("core spec %s exists", (spec) => {
  expect(existsSync(path.resolve(import.meta.dirname, "../..", spec))).toBe(
    true,
  );
});

describe("specsFor", () => {
  const specs = {
    "tests/e2e/bell-popover.spec.ts": "open the Notification bell",
    "tests/e2e/brands.spec.ts": "create a brand",
    "tests/e2e/rich-text.spec.ts": "type in the editor",
  };

  it("adds the specs that mention the area, the changed specs and the core", () => {
    expect(
      specsFor(
        {
          full: false,
          areas: ["notifications"],
          specs: ["tests/e2e/rich-text.spec.ts"],
          units: [],
        },
        specs,
      ),
    ).toEqual(
      [
        ...CORE_SPECS,
        "tests/e2e/bell-popover.spec.ts",
        "tests/e2e/rich-text.spec.ts",
      ].sort(),
    );
  });

  it("matches an app area by its stem", () => {
    expect(
      specsFor(
        { full: false, areas: ["brand-app"], specs: [], units: [] },
        specs,
      ),
    ).toContain("tests/e2e/brands.spec.ts");
  });
});

describe("onlySpecs", () => {
  const keys = [
    "[browser] › tests/e2e/a.spec.ts › one",
    "[browser] › tests/e2e/b.spec.ts › two",
  ];

  it("keeps the tests of the listed spec files", () => {
    expect(onlySpecs(keys, ["tests/e2e/b.spec.ts"])).toEqual([keys[1]]);
  });

  it("keeps every test for an empty list", () => {
    expect(onlySpecs(keys, [])).toEqual(keys);
  });
});

describe("can-narrow.sh, the quick check that lets a full run skip the plan", () => {
  const ROOT = path.resolve(import.meta.dirname, "../..");
  const canNarrow = (files: string[]) =>
    execFileSync("bash", [path.join(ROOT, ".github/scripts/can-narrow.sh")], {
      input: files.join("\n"),
      encoding: "utf8",
    }).trim();

  const shapes = [
    "docs/a/b.txt",
    ".vscode/settings.json",
    "src/a/README.md",
    "tests/e2e/x.spec.ts",
    "tests/api/x.spec.ts",
    "src/lib/x.test.ts",
    "src/features/x/components/y.test.tsx",
    ...AREAS.flatMap((area) => [
      `src/features/${area}/components/x.tsx`,
      `src/features/${area}/components/nested/x.ts`,
    ]),
  ];
  const tracked = execFileSync("git", ["ls-files"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);

  it("says a change can narrow whenever affected.ts would narrow it", () => {
    const narrowed = [...shapes, ...tracked].filter(
      (file) => !scopeOf([file], () => PLAIN).full,
    );
    expect(narrowed.length).toBeGreaterThan(shapes.length);
    const missing =
      canNarrow(narrowed) === "narrow=true"
        ? []
        : narrowed.filter((file) => canNarrow([file]) !== "narrow=true");
    expect(
      missing,
      "affected.ts narrows these paths, but .github/scripts/can-narrow.sh does not list them. Add their pattern there.",
    ).toEqual([]);
  });

  it.each([
    ["app source", ["src/app/page.tsx"]],
    ["a money component", ["src/features/payouts/components/x.tsx"]],
    ["a workflow", ["docs/x.md", ".github/workflows/devserver.yaml"]],
  ])("says a change cannot narrow for %s", (_name, files) => {
    expect(canNarrow(files)).toBe("narrow=false");
  });
});
