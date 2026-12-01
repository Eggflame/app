import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import {
  adminCreateTrackedLinkAction,
  adminDeleteTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminResetTrackedLinkClicksAction,
} from "@/features/deliverables/actions/admin-tracked-link";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const LOCKED_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

const SHORT_LINK_BASE_URL = "http://127.0.0.1:3114";

const ACTIVE_CAMPAIGN = { status: "active", archivedAt: null };

function setDeliverable(
  trackedLink: { slug: string; destinationUrl: string } | null,
  campaign: { status: string; archivedAt: Date | null } = ACTIVE_CAMPAIGN,
) {
  resolve(db.deliverable.findUnique, {
    id: "del_1",
    trackedLink,
    lineItem: { campaign },
  });
}

function setMissingDeliverable() {
  resolve(db.deliverable.findUnique, null);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SHORT_LINK_BASE_URL", SHORT_LINK_BASE_URL);
  setDeliverable(null);
  vi.mocked(db.trackedLink.create).mockImplementation((async (args: {
    data: { slug: string; destinationUrl: string };
  }) => ({
    slug: args.data.slug,
    destinationUrl: args.data.destinationUrl,
  })) as never);
  resolve(db.trackedLink.updateMany, { count: 1 });
  resolve(db.trackedLink.deleteMany, { count: 1 });
  resolve(db.trackedLink.findFirst, { id: "link_1" });
  resolve(db.trackedLinkDailyClicks.deleteMany, { count: 2 });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("adminCreateTrackedLinkAction", () => {
  it("rejects a signed-out actor", async () => {
    setActor({ signedIn: false });

    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/launch",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it("rejects a non-admin actor", async () => {
    setActor({ role: "user" });

    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/launch",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it.each(["", "not a url", "javascript:alert(1)", "ftp://brand.test/launch"])(
    "rejects %o as a destination at the schema boundary",
    async (input) => {
      const result = await adminCreateTrackedLinkAction({
        deliverableId: "del_1",
        destinationUrl: input,
      });

      expect(result?.validationErrors).toBeDefined();
      expect(db.deliverable.findUnique).not.toHaveBeenCalled();
      expect(db.trackedLink.create).not.toHaveBeenCalled();
    },
  );

  it("rejects an empty deliverable id at the schema boundary", async () => {
    const result = await adminCreateTrackedLinkAction({
      deliverableId: "",
      destinationUrl: "https://brand.test/launch",
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it("rejects an unknown deliverable before minting", async () => {
    setMissingDeliverable();

    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_missing",
      destinationUrl: "https://brand.test/launch",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it("mints the link and returns the short URL built from the env base", async () => {
    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/launch",
    });

    const slug = result?.data?.slug;
    expect(slug).toMatch(/^[0-9bcdfghjklmnpqrstvwxyz]{8}$/);
    expect(result?.data).toEqual({
      deliverableId: "del_1",
      slug,
      destinationUrl: "https://brand.test/launch",
      shortUrl: `${SHORT_LINK_BASE_URL}/${slug}`,
    });
    expect(db.trackedLink.create).toHaveBeenCalledWith({
      data: {
        deliverableId: "del_1",
        destinationUrl: "https://brand.test/launch",
        slug,
      },
      select: { slug: true, destinationUrl: true },
    });
  });

  it("stores a bare domain with the https scheme added", async () => {
    await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "brand.test/launch",
    });

    expect(db.trackedLink.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          destinationUrl: "https://brand.test/launch",
        }),
      }),
    );
  });

  it("refuses to mint a second link for an already-linked deliverable", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/other",
    });

    expect(result?.serverError).toBe(
      "This deliverable already has a short link.",
    );
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it("surfaces the same error when the unique index catches a racing mint", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(
      Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
        meta: { target: "deliverableId_1" },
      }),
    );

    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/launch",
    });

    expect(result?.serverError).toBe(
      "This deliverable already has a short link.",
    );
  });

  it("writes nothing when the short-link base URL is not configured", async () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "");

    await expect(
      adminCreateTrackedLinkAction({
        deliverableId: "del_1",
        destinationUrl: "https://brand.test/launch",
      }),
    ).rejects.toThrow(/SHORT_LINK_BASE_URL/);
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });
});

describe("adminEditTrackedLinkDestinationAction", () => {
  it("rejects a signed-out actor", async () => {
    setActor({ signedIn: false });

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a non-admin actor", async () => {
    setActor({ role: "user" });

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it.each(["", "not a url", "javascript:alert(1)"])(
    "rejects %o as a destination at the schema boundary",
    async (input) => {
      const result = await adminEditTrackedLinkDestinationAction({
        deliverableId: "del_1",
        destinationUrl: input,
      });

      expect(result?.validationErrors).toBeDefined();
      expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
    },
  );

  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_missing",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("refuses to edit a deliverable that has no link yet", async () => {
    setDeliverable(null);

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.serverError).toBe("This deliverable has no short link yet.");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("repoints the destination, keeping the slug and short URL", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/next",
      shortUrl: `${SHORT_LINK_BASE_URL}/bcdf1234`,
    });
    expect(db.trackedLink.updateMany).toHaveBeenCalledWith({
      where: { deliverableId: "del_1" },
      data: { destinationUrl: "https://brand.test/next" },
    });
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

  it("returns the race error when the guarded update touches zero rows", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.updateMany, { count: 0 });

    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: "https://brand.test/next",
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
  });
});

describe("adminDeleteTrackedLinkAction", () => {
  it("rejects a non-admin actor", async () => {
    setActor({ role: "user" });

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_missing",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses to delete when the deliverable has no link", async () => {
    setDeliverable(null);

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe("This deliverable has no short link yet.");
    expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes the link of a linked deliverable", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_1",
    });

    expect(result?.data).toEqual({ deliverableId: "del_1" });
    expect(db.trackedLink.findFirst).toHaveBeenCalledWith({
      where: { deliverableId: "del_1" },
      select: { id: true },
    });
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(db.trackedLinkDailyClicks.deleteMany).toHaveBeenCalledWith({
      where: { trackedLinkId: "link_1" },
    });
    expect(db.trackedLink.deleteMany).toHaveBeenCalledWith({
      where: { id: "link_1" },
    });
  });

  it("returns the race error when the link is gone before the delete", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.findFirst, null);

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
    expect(db.trackedLinkDailyClicks.deleteMany).not.toHaveBeenCalled();
    expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
  });

  it("returns the race error when the delete touches zero rows", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.deleteMany, { count: 0 });

    const result = await adminDeleteTrackedLinkAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
  });
});

describe("adminResetTrackedLinkClicksAction", () => {
  it("rejects a non-admin actor", async () => {
    setActor({ role: "user" });

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_missing",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("refuses to reset when the deliverable has no link", async () => {
    setDeliverable(null);

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe("This deliverable has no short link yet.");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("sets both counters to zero and leaves slug and destination alone", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_1",
    });

    expect(result?.data).toEqual({ deliverableId: "del_1" });
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(db.trackedLinkDailyClicks.deleteMany).toHaveBeenCalledWith({
      where: { trackedLinkId: "link_1" },
    });
    expect(db.trackedLink.updateMany).toHaveBeenCalledWith({
      where: { id: "link_1" },
      data: { clickCount: 0, filteredClickCount: 0 },
    });
  });

  it("returns the race error when the link is gone before the reset", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.findFirst, null);

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
    expect(db.trackedLinkDailyClicks.deleteMany).not.toHaveBeenCalled();
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("returns the race error when the reset touches zero rows", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.updateMany, { count: 0 });

    const result = await adminResetTrackedLinkClicksAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
  });
});

describe("tracked link actions on a locked campaign", () => {
  const link = { slug: "bcdf1234", destinationUrl: "https://brand.test/old" };
  const destination = {
    deliverableId: "del_1",
    destinationUrl: "https://brand.test/new",
  };

  it.each([
    ["cancelled", { status: "cancelled", archivedAt: null }],
    [
      "archived",
      { status: "active", archivedAt: new Date("2026-03-01T00:00:00.000Z") },
    ],
  ])(
    "rejects every link change on a %s campaign and writes nothing",
    async (_state, campaign) => {
      setDeliverable(null, campaign);
      const create = await adminCreateTrackedLinkAction(destination);

      setDeliverable(link, campaign);
      const edit = await adminEditTrackedLinkDestinationAction(destination);
      const remove = await adminDeleteTrackedLinkAction({
        deliverableId: "del_1",
      });
      const reset = await adminResetTrackedLinkClicksAction({
        deliverableId: "del_1",
      });

      for (const result of [create, edit, remove, reset]) {
        expect(result?.serverError).toBe(LOCKED_MESSAGE);
      }
      expect(db.trackedLink.create).not.toHaveBeenCalled();
      expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
      expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
      expect(db.trackedLinkDailyClicks.deleteMany).not.toHaveBeenCalled();
    },
  );
});
