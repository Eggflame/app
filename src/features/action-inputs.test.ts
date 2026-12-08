import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({ auth: { api: {} } }));
vi.mock("@/lib/safe-action", () => {
  type Mounted = { client: string; schemas: unknown[]; bound?: boolean };
  const builder = (mounted: Mounted): object => ({
    inputSchema: (schema: unknown) =>
      builder({ ...mounted, schemas: [...mounted.schemas, schema] }),
    bindArgsSchemas: (schemas: unknown[]) =>
      builder({
        ...mounted,
        bound: true,
        schemas: [...mounted.schemas, ...schemas],
      }),
    metadata: () => builder(mounted),
    use: () => builder(mounted),
    action: () => mounted,
    stateAction: () => mounted,
  });
  const client = (name: string) => builder({ client: name, schemas: [] });
  return {
    ActionError: class extends Error {},
    actionClient: client("actionClient"),
    sessionActionClient: client("sessionActionClient"),
    adminActionClient: client("adminActionClient"),
    adminContextClient: client("adminContextClient"),
    creatorContextClient: client("creatorContextClient"),
    creatorActionClient: client("creatorActionClient"),
    brandActionClient: client("brandActionClient"),
    organizationActionClient: client("organizationActionClient"),
  };
});

const FEATURES_DIR = join(process.cwd(), "src/features");
const ADMIN_CLIENTS = ["adminActionClient", "adminContextClient"];
const OWNER_ID = /^(organi[sz]ation|org|creator|brand)_?(ids?|slug)$/i;

type Mounted = { client: string; schemas: unknown[]; bound?: boolean };

function ownerIds(schema: unknown, seen = new Set<unknown>()): string[] {
  if (typeof schema !== "object" || !schema || seen.has(schema)) return [];
  seen.add(schema);
  if (!(schema instanceof z.ZodType)) {
    return Object.values(schema).flatMap((value) => ownerIds(value, seen));
  }
  const def = schema._zod.def as unknown as Record<string, unknown>;
  const keys = Object.keys((def.shape as object) ?? {}).filter((key) =>
    OWNER_ID.test(key),
  );
  const lazy = def.type === "lazy" ? (def.getter as () => unknown)() : null;
  return [
    ...keys,
    ...[...Object.values(def), lazy].flatMap((value) => ownerIds(value, seen)),
  ];
}

function violations(file: string, action: Mounted): string[] {
  const { client, schemas, bound } = action;
  if (ADMIN_CLIENTS.includes(client)) return [];
  if (bound) {
    return [
      `${file}: a ${client} action uses bindArgsSchemas, which takes values this test cannot name. Put them in inputSchema.`,
    ];
  }
  if (schemas.some((schema) => !(schema instanceof z.ZodType))) {
    return [
      `${file}: pass a zod schema object to inputSchema, so this test can read its keys.`,
    ];
  }
  return ownerIds(schemas).map(
    (key) =>
      `${file}: the input of a ${client} action accepts "${key}". Remove it and take the organization or creator from ctx.`,
  );
}

function unmounted(file: string, module: object): string[] {
  return Object.entries(module)
    .filter(([, value]) => !(value as Partial<Mounted> | null)?.client)
    .map(
      ([name]) =>
        `${file} exports ${name} without an action client. Mount it on a client from @/lib/safe-action, or move it out of actions/.`,
    );
}

function actionFiles(): string[] {
  return readdirSync(FEATURES_DIR, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter(
      (file) =>
        /^[^/]+\/actions\/.+\.ts$/.test(file) && !file.endsWith(".test.ts"),
    );
}

describe("action inputs take no organization or creator id", () => {
  const mounted: [string, Mounted][] = [];
  const raw: string[] = [];

  beforeAll(async () => {
    for (const file of actionFiles()) {
      const module = await import(join(FEATURES_DIR, file));
      raw.push(...unmounted(file, module));
      for (const value of Object.values(module)) {
        const action = value as Mounted;
        if (action?.client) mounted.push([file, action]);
      }
    }
  }, 60_000);

  it("reads the portal actions and their schemas", () => {
    expect(new Set(mounted.map(([file]) => file)).size).toBe(
      actionFiles().length,
    );
    const brand = mounted.find(([, a]) => a.client === "brandActionClient");
    expect(brand?.[1].schemas.length).toBeGreaterThan(0);
  });

  it("exports only actions mounted on a client", () => {
    expect(raw).toEqual([]);
    expect(unmounted("x.ts", { save: async () => {} })).toHaveLength(1);
  });

  it("holds for every action outside the admin clients", () => {
    expect(mounted.flatMap(([file, a]) => violations(file, a))).toEqual([]);
  });

  it.each([
    ["at the top", z.object({ organizationId: z.string() })],
    [
      "nested",
      z.object({ rows: z.array(z.object({ creatorId: z.string() })) }),
    ],
    [
      "behind a refine and a union",
      z.union([
        z.object({ name: z.string() }),
        z.object({ brandId: z.string().optional() }).refine(() => true),
      ]),
    ],
    [
      "behind a preprocess",
      z.preprocess((v) => v, z.object({ organizationId: z.string() })),
    ],
    ["behind a lazy", z.lazy(() => z.object({ creatorIds: z.string() }))],
  ])("fails a schema with an id %s", (_, schema) => {
    const action = { client: "brandActionClient", schemas: [schema] };
    expect(violations("x.ts", action)).toEqual([
      expect.stringContaining("from ctx"),
    ]);
  });

  it("fails a schema it cannot read", () => {
    const action = { client: "creatorActionClient", schemas: [async () => {}] };
    expect(violations("x.ts", action)).toHaveLength(1);
  });

  it("fails bound arguments", () => {
    const schemas = [z.string()];
    const action = { client: "brandActionClient", schemas, bound: true };
    expect(violations("x.ts", action)).toHaveLength(1);
  });

  it("lets an admin action name an organization", () => {
    const schemas = [z.object({ organizationId: z.string() })];
    const action = { client: "adminActionClient", schemas };
    expect(violations("x.ts", action)).toEqual([]);
  });
});
