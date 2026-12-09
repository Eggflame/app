import { describe, expect, it, vi } from "vitest";
import {
  adminCreateTrackedLinkAction,
  adminDeleteTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminResetTrackedLinkClicksAction,
} from "@/features/deliverables/actions/admin-tracked-link";
import { prisma } from "../../helpers/db";
import {
  allTrackedLinks,
  campaignWithDeliverables,
  LOCKED_MESSAGE,
  MISSING_ID,
  seedTrackedLink,
} from "./scenario";

const SHORT_LINK_BASE_URL = "http://127.0.0.1:3001";
const NOT_LINKED = "This deliverable has no short link yet.";

async function linkedDeliverables() {
  const seeded = await campaignWithDeliverables("active");
  const [deliverableId, siblingId] = seeded.deliverableIds;
  const link = await seedTrackedLink(deliverableId, "bcdf1234");
  await seedTrackedLink(siblingId, "bcdf5678", "https://brand.test/sibling");
  return { ...seeded, deliverableId, siblingId, link };
}

async function linkOf(deliverableId: string) {
  return await prisma.trackedLink.findUnique({
    where: { deliverableId },
    include: { dailyClicks: { orderBy: { day: "asc" } } },
  });
}

describe("adminCreateTrackedLinkAction", () => {
  it("mints one link and returns the short URL built from the configured base", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const [deliverableId] = deliverableIds;

    const result = await adminCreateTrackedLinkAction({
      deliverableId,
      destinationUrl: "https://brand.test/launch",
    });

    const links = await allTrackedLinks();
    expect(links).toEqual([
      expect.objectContaining({
        deliverableId,
        destinationUrl: "https://brand.test/launch",
        clickCount: 0,
        filteredClickCount: 0,
      }),
    ]);
    const { slug } = links[0];
    expect(slug).toMatch(/^[0-9bcdfghjklmnpqrstvwxyz]{8}$/);
    expect(result).toEqual({
      data: {
        deliverableId,
        slug,
        destinationUrl: "https://brand.test/launch",
        shortUrl: `${SHORT_LINK_BASE_URL}/${slug}`,
      },
    });
  });

  it("stores a bare domain with the https scheme added", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");

    await adminCreateTrackedLinkAction({
      deliverableId: deliverableIds[0],
      destinationUrl: "brand.test/launch",
    });

    expect(await linkOf(deliverableIds[0])).toMatchObject({
      destinationUrl: "https://brand.test/launch",
    });
  });

  it("refuses a second link for an already-linked deliverable", async () => {
    const { deliverableId } = await linkedDeliverables();
    const before = await allTrackedLinks();

    const result = await adminCreateTrackedLinkAction({
      deliverableId,
      destinationUrl: "https://brand.test/other",
    });

    expect(result).toEqual({
      serverError: "This deliverable already has a short link.",
    });
    expect(await allTrackedLinks()).toEqual(before);
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminCreateTrackedLinkAction({
      deliverableId: MISSING_ID,
      destinationUrl: "https://brand.test/launch",
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
    expect(await allTrackedLinks()).toEqual([]);
  });

  it.each(["", "not a url", "javascript:alert(1)", "ftp://brand.test/launch"])(
    "rejects %o as a destination",
    async (destinationUrl) => {
      const { deliverableIds } = await campaignWithDeliverables("active");

      const result = await adminCreateTrackedLinkAction({
        deliverableId: deliverableIds[0],
        destinationUrl,
      });

      expect(result).toHaveProperty("validationErrors");
      expect(await allTrackedLinks()).toEqual([]);
    },
  );

  it("writes nothing when the short-link base URL is not configured", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    vi.stubEnv("SHORT_LINK_BASE_URL", "");
    try {
      const result = await adminCreateTrackedLinkAction({
        deliverableId: deliverableIds[0],
        destinationUrl: "https://brand.test/launch",
      });

      expect(result).toEqual({
        serverError: "Something went wrong while executing the operation.",
      });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(await allTrackedLinks()).toEqual([]);
  });
});

describe("adminEditTrackedLinkDestinationAction", () => {
  it("repoints only this destination and keeps the slug, counters and clicks", async () => {
    const { deliverableId, siblingId } = await linkedDeliverables();
    const before = await linkOf(deliverableId);
    const siblingBefore = await linkOf(siblingId);

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId,
      destinationUrl: "https://brand.test/next",
    });

    expect(result).toEqual({
      data: {
        deliverableId,
        slug: "bcdf1234",
        destinationUrl: "https://brand.test/next",
        shortUrl: `${SHORT_LINK_BASE_URL}/bcdf1234`,
      },
    });
    expect(await linkOf(deliverableId)).toEqual({
      ...before,
      destinationUrl: "https://brand.test/next",
    });
    expect(await linkOf(siblingId)).toEqual(siblingBefore);
  });

  it("refuses a deliverable that has no link yet", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: deliverableIds[0],
      destinationUrl: "https://brand.test/next",
    });

    expect(result).toEqual({ serverError: NOT_LINKED });
    expect(await allTrackedLinks()).toEqual([]);
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: MISSING_ID,
      destinationUrl: "https://brand.test/next",
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });

  it.each(["", "not a url", "javascript:alert(1)"])(
    "rejects %o as a destination",
    async (destinationUrl) => {
      const { deliverableId } = await linkedDeliverables();
      const before = await allTrackedLinks();

      const result = await adminEditTrackedLinkDestinationAction({
        deliverableId,
        destinationUrl,
      });

      expect(result).toHaveProperty("validationErrors");
      expect(await allTrackedLinks()).toEqual(before);
    },
  );
});

describe("adminDeleteTrackedLinkAction", () => {
  it("deletes only this link and its daily clicks", async () => {
    const { deliverableId, siblingId } = await linkedDeliverables();
    const siblingBefore = await linkOf(siblingId);

    const result = await adminDeleteTrackedLinkAction({ deliverableId });

    expect(result).toEqual({ data: { deliverableId } });
    expect(await linkOf(deliverableId)).toBeNull();
    expect(await allTrackedLinks()).toEqual([siblingBefore]);
    expect(await prisma.trackedLinkDailyClicks.count()).toBe(2);
  });

  it("refuses a deliverable that has no link", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: deliverableIds[0],
    });

    expect(result).toEqual({ serverError: NOT_LINKED });
  });

  it("rejects an unknown deliverable", async () => {
    await linkedDeliverables();
    const before = await allTrackedLinks();

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: MISSING_ID,
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
    expect(await allTrackedLinks()).toEqual(before);
  });
});

describe("adminResetTrackedLinkClicksAction", () => {
  it("zeroes only this link's counters and daily clicks and keeps slug and destination", async () => {
    const { deliverableId, siblingId, link } = await linkedDeliverables();
    const siblingBefore = await linkOf(siblingId);

    const result = await adminResetTrackedLinkClicksAction({ deliverableId });

    expect(result).toEqual({ data: { deliverableId } });
    expect(await linkOf(deliverableId)).toEqual({
      ...link,
      clickCount: 0,
      filteredClickCount: 0,
      dailyClicks: [],
    });
    expect(await linkOf(siblingId)).toEqual(siblingBefore);
  });

  it("refuses a deliverable that has no link", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: deliverableIds[0],
    });

    expect(result).toEqual({ serverError: NOT_LINKED });
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: MISSING_ID,
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });
});

describe("tracked link actions on a locked campaign", () => {
  it.each([
    ["cancelled", "cancelled", false],
    ["archived", "active", true],
  ] as const)(
    "rejects every link change on a %s campaign and writes nothing",
    async (_state, status, archived) => {
      const seeded = await campaignWithDeliverables(status, { archived });
      const [linked, unlinked] = seeded.deliverableIds;
      await seedTrackedLink(linked, "bcdf1234", "https://brand.test/old");
      const before = await allTrackedLinks();
      const destination = "https://brand.test/new";

      const results = [
        await adminCreateTrackedLinkAction({
          deliverableId: unlinked,
          destinationUrl: destination,
        }),
        await adminEditTrackedLinkDestinationAction({
          deliverableId: linked,
          destinationUrl: destination,
        }),
        await adminDeleteTrackedLinkAction({ deliverableId: linked }),
        await adminResetTrackedLinkClicksAction({ deliverableId: linked }),
      ];

      expect(results).toEqual(
        Array.from({ length: 4 }, () => ({ serverError: LOCKED_MESSAGE })),
      );
      expect(await allTrackedLinks()).toEqual(before);
    },
  );
});
