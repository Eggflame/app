import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import {
  adminCreateTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminSetTrackedLinkExpiryAction,
} from "@/features/deliverables/actions/admin-tracked-link";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const SHORT_LINK_BASE_URL = "http://127.0.0.1:3114";

function setDeliverable(
  trackedLink: { slug: string; destinationUrl: string } | null,
) {
  resolve(db.deliverable.findUnique, { id: "del_1", trackedLink });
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

  it.each([
    "",
    "not a url",
    "javascript:alert(1)",
    "ftp://brand.test/launch",
  ])("rejects %o as a destination at the schema boundary", async (input) => {
    const result = await adminCreateTrackedLinkAction({
      deliverableId: "del_1",
      destinationUrl: input,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
    expect(db.trackedLink.create).not.toHaveBeenCalled();
  });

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
      expiresAt: null,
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

  it.each([
    "",
    "not a url",
    "javascript:alert(1)",
  ])("rejects %o as a destination at the schema boundary", async (input) => {
    const result = await adminEditTrackedLinkDestinationAction({
      deliverableId: "del_1",
      destinationUrl: input,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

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

describe("adminSetTrackedLinkExpiryAction", () => {
  const EXPIRY = new Date("2026-09-01T00:00:00Z");

  it("rejects a signed-out actor", async () => {
    setActor({ signedIn: false });

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a non-admin actor", async () => {
    setActor({ role: "user" });

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a malformed date at the schema boundary", async () => {
    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: "not a date" as unknown as Date,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_missing",
      expiresAt: EXPIRY,
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("refuses to set an expiry on a deliverable that has no link yet", async () => {
    setDeliverable(null);

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });

    expect(result?.serverError).toBe("This deliverable has no short link yet.");
    expect(db.trackedLink.updateMany).not.toHaveBeenCalled();
  });

  it("persists a valid expiry date", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });
    expect(db.trackedLink.updateMany).toHaveBeenCalledWith({
      where: { deliverableId: "del_1" },
      data: { expiresAt: EXPIRY },
    });
  });

  it("clears the expiry back to null", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: null,
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      expiresAt: null,
    });
    expect(db.trackedLink.updateMany).toHaveBeenCalledWith({
      where: { deliverableId: "del_1" },
      data: { expiresAt: null },
    });
  });

  it("returns the race error when the guarded update touches zero rows", async () => {
    setDeliverable({
      slug: "bcdf1234",
      destinationUrl: "https://brand.test/launch",
    });
    resolve(db.trackedLink.updateMany, { count: 0 });

    const result = await adminSetTrackedLinkExpiryAction({
      deliverableId: "del_1",
      expiresAt: EXPIRY,
    });

    expect(result?.serverError).toBe(
      "Short link changed since it was loaded. Refresh and try again.",
    );
  });
});

describe("tracked link actions", () => {
  it("expose no way to delete a link", async () => {
    const actions = await import(
      "@/features/deliverables/actions/admin-tracked-link"
    );

    expect(
      Object.keys(actions).filter((name) => /delete|remove/i.test(name)),
    ).toEqual([]);
    expect(db.trackedLink.delete).not.toHaveBeenCalled();
    expect(db.trackedLink.deleteMany).not.toHaveBeenCalled();
  });
});
