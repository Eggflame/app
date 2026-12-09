import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminCreateTrackedLinkAction } from "@/features/deliverables/actions/admin-tracked-link";
import {
  DeliverableAlreadyLinkedError,
  mintTrackedLink,
} from "@/features/deliverables/db";
import { captureLogs } from "../logs";
import {
  allTrackedLinks,
  campaignWithDeliverables,
  seedTrackedLink,
} from "./scenario";

const slugs = vi.hoisted(() => ({
  queue: [] as (string | Error)[],
  drawn: 0,
}));

vi.mock("nanoid", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nanoid")>()),
  customAlphabet: () => () => {
    slugs.drawn += 1;
    const next = slugs.queue.length > 1 ? slugs.queue.shift() : slugs.queue[0];
    if (next instanceof Error) throw next;
    if (next === undefined) throw new Error("No slug queued");
    return next;
  },
}));

function queueSlugs(...next: (string | Error)[]) {
  slugs.queue = next;
  slugs.drawn = 0;
}

function uniqueViolation(target?: unknown): Error {
  return Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
    ...(target === undefined ? {} : { meta: { target } }),
  });
}

async function linkedSibling() {
  const seeded = await campaignWithDeliverables("active");
  const [deliverableId, siblingId] = seeded.deliverableIds;
  await seedTrackedLink(siblingId, "bcdf1234");
  return { deliverableId };
}

beforeEach(() => {
  queueSlugs();
});

describe("minting a slug that the unique index already holds", () => {
  it("retries with a fresh slug and logs each collision", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs("bcdf1234", "bcdf1234", "bcdf9999");
    const logged = captureLogs();

    const link = await mintTrackedLink(deliverableId, "https://brand.test");

    expect(link).toEqual({
      slug: "bcdf9999",
      destinationUrl: "https://brand.test",
    });
    expect(slugs.drawn).toBe(3);
    expect(
      (await allTrackedLinks()).map((row) => [row.deliverableId, row.slug]),
    ).toContainEqual([deliverableId, "bcdf9999"]);
    expect(logged()).toContain(
      "Tracked link slug collided; retrying with a fresh slug",
    );
    expect(logged()).toContain('"attempt":2');
    expect(logged()).not.toContain('"attempt":3');
  });

  it("gives up after six collisions and writes nothing", async () => {
    const { deliverableId } = await linkedSibling();
    const before = await allTrackedLinks();
    queueSlugs("bcdf1234");

    await expect(
      mintTrackedLink(deliverableId, "https://brand.test"),
    ).rejects.toThrow(
      `Could not mint a unique tracked link slug for deliverable ${deliverableId}`,
    );
    expect(slugs.drawn).toBe(6);
    expect(await allTrackedLinks()).toEqual(before);
  });

  it("skips a slug the redirect service reserves", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs("health", "bcdf0001");

    const link = await mintTrackedLink(deliverableId, "https://brand.test");

    expect(link.slug).toBe("bcdf0001");
  });
});

describe("the unique-violation shape other Prisma connectors report", () => {
  it("reads an array target that names the deliverable without retrying", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs(uniqueViolation(["deliverableId"]), "bcdf0001");

    await expect(
      mintTrackedLink(deliverableId, "https://brand.test"),
    ).rejects.toThrow(DeliverableAlreadyLinkedError);
    expect(slugs.drawn).toBe(1);
  });

  it("retries on an array target that names the slug", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs(uniqueViolation(["slug"]), "bcdf0001");

    const link = await mintTrackedLink(deliverableId, "https://brand.test");

    expect(link.slug).toBe("bcdf0001");
  });

  it.each([
    ["no target", undefined],
    ["an empty target", []],
    ["a numeric target", 7],
  ])("rethrows a violation with %s", async (_case, target) => {
    const { deliverableId } = await linkedSibling();
    const error = uniqueViolation(target);
    queueSlugs(error, "bcdf0001");

    await expect(
      mintTrackedLink(deliverableId, "https://brand.test"),
    ).rejects.toBe(error);
    expect(slugs.drawn).toBe(1);
  });

  it("rethrows an error that is not a unique violation", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs(Object.assign(new Error("boom"), { code: "P2025" }));

    await expect(
      mintTrackedLink(deliverableId, "https://brand.test"),
    ).rejects.toThrow("boom");
    expect(slugs.drawn).toBe(1);
  });
});

describe("adminCreateTrackedLinkAction when a racing mint wins", () => {
  it("reports the deliverable as already linked", async () => {
    const { deliverableId } = await linkedSibling();
    const before = await allTrackedLinks();
    queueSlugs(uniqueViolation("deliverableId_1"));

    const result = await adminCreateTrackedLinkAction({
      deliverableId,
      destinationUrl: "https://brand.test/launch",
    });

    expect(result).toEqual({
      serverError: "This deliverable already has a short link.",
    });
    expect(await allTrackedLinks()).toEqual(before);
  });

  it("reports any other mint failure as the generic error", async () => {
    const { deliverableId } = await linkedSibling();
    queueSlugs(new Error("mongo down"));

    const result = await adminCreateTrackedLinkAction({
      deliverableId,
      destinationUrl: "https://brand.test/launch",
    });

    expect(result).toEqual({
      serverError: "Something went wrong while executing the operation.",
    });
  });
});
