import { describe, expect, it } from "vitest";
import {
  approveDeliverable,
  claimDeliverableForRelease,
  creatorOwnsChannel,
  DeliverableAlreadyLinkedError,
  deleteTrackedLink,
  ensureDeliverablesForCampaign,
  getAdminDeliverableDetail,
  getDeliverableLegalityContext,
  getDeliverablePublicationContext,
  getDeliverableTrackedLink,
  getTrackedLinkDailyClicks,
  mintTrackedLink,
  resetTrackedLinkClicks,
  unapproveDeliverable,
  updateDeliverableDescription,
  updateTrackedLinkDestination,
} from "@/features/deliverables/db";
import { prisma } from "../../helpers/db";
import { seedCreator } from "../../helpers/seed";
import {
  ARCHIVED_AT,
  allDeliverables,
  allTrackedLinks,
  campaignWithDeliverables,
  deliverableRow,
  MISSING_ID,
  seedTrackedLink,
} from "./scenario";

const APPROVED_AT = new Date("2026-02-10T10:00:00.000Z");

async function approve(deliverableId: string) {
  await prisma.deliverable.update({
    where: { id: deliverableId },
    data: { status: "approved", approvedAt: APPROVED_AT },
  });
}

async function payoutOn(
  campaignId: string,
  lineItemId: string,
  data: { stripeTransferId?: string; transferAttemptedAt?: Date } = {},
) {
  return await prisma.payout.create({
    data: { campaignId, lineItemId, currency: "EUR", ...data },
  });
}

describe("ensureDeliverablesForCampaign", () => {
  it("creates an empty deliverable for each line item of this campaign that lacks one", async () => {
    const seeded = await campaignWithDeliverables("draft", { count: 3 });
    const other = await campaignWithDeliverables("draft", { count: 1 });
    const [kept, ...missing] = seeded.campaign.lineItemIds;
    await prisma.deliverable.deleteMany({
      where: {
        lineItemId: { in: [...missing, other.campaign.lineItemIds[0]] },
      },
    });

    const created = await ensureDeliverablesForCampaign(
      seeded.campaign.campaignId,
    );

    expect(created).toBe(2);
    const rows = await prisma.deliverable.findMany({
      where: { lineItemId: { in: seeded.campaign.lineItemIds } },
      select: { lineItemId: true, description: true, status: true },
    });
    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => missing.includes(row.lineItemId))).toEqual(
      missing.map((lineItemId) =>
        expect.objectContaining({
          lineItemId,
          description: "",
          status: "pending",
        }),
      ),
    );
    expect(rows.find((row) => row.lineItemId === kept)?.description).not.toBe(
      "",
    );
    expect(
      await prisma.deliverable.count({
        where: { lineItemId: other.campaign.lineItemIds[0] },
      }),
    ).toBe(0);
  });

  it("creates nothing and returns 0 when every line item has one", async () => {
    const seeded = await campaignWithDeliverables("draft");
    const before = await allDeliverables();

    expect(
      await ensureDeliverablesForCampaign(seeded.campaign.campaignId),
    ).toBe(0);
    expect(await allDeliverables()).toEqual(before);
  });
});

describe("getDeliverableLegalityContext", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getDeliverableLegalityContext(MISSING_ID)).toBeNull();
  });

  it("flattens status, campaign and the released transfer id", async () => {
    const seeded = await campaignWithDeliverables("active", {
      archived: true,
    });
    const [deliverableId] = seeded.deliverableIds;
    await approve(deliverableId);
    await payoutOn(seeded.campaign.campaignId, seeded.campaign.lineItemIds[0], {
      stripeTransferId: "tr_seeded",
    });

    expect(await getDeliverableLegalityContext(deliverableId)).toEqual({
      status: "approved",
      campaignId: seeded.campaign.campaignId,
      campaignStatus: "active",
      campaignArchivedAt: ARCHIVED_AT,
      payoutTransferId: "tr_seeded",
      transferAttempted: false,
    });
  });

  it("reports an attempted transfer that has no id yet", async () => {
    const seeded = await campaignWithDeliverables("active");
    await payoutOn(seeded.campaign.campaignId, seeded.campaign.lineItemIds[0], {
      transferAttemptedAt: new Date(),
    });

    expect(
      await getDeliverableLegalityContext(seeded.deliverableIds[0]),
    ).toEqual({
      status: "pending",
      campaignId: seeded.campaign.campaignId,
      campaignStatus: "active",
      campaignArchivedAt: null,
      payoutTransferId: null,
      transferAttempted: true,
    });
  });

  it("reports no transfer when the line item has no payout", async () => {
    const seeded = await campaignWithDeliverables("active");

    expect(
      await getDeliverableLegalityContext(seeded.deliverableIds[0]),
    ).toMatchObject({ payoutTransferId: null, transferAttempted: false });
  });
});

describe("approveDeliverable", () => {
  it("flips only this pending deliverable and stamps the given time", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId, siblingId] = seeded.deliverableIds;
    const siblingBefore = await deliverableRow(siblingId);

    expect(await approveDeliverable(deliverableId, APPROVED_AT)).toBe(1);
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "approved",
      approvedAt: APPROVED_AT,
    });
    expect(await deliverableRow(siblingId)).toEqual(siblingBefore);
  });

  it("stamps the current time by default", async () => {
    const seeded = await campaignWithDeliverables("active");
    const before = Date.now();

    await approveDeliverable(seeded.deliverableIds[0]);

    const { approvedAt } = await deliverableRow(seeded.deliverableIds[0]);
    expect(approvedAt?.getTime()).toBeGreaterThanOrEqual(before);
    expect(approvedAt?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("returns 0 and keeps the first approval when the deliverable is not pending", async () => {
    const seeded = await campaignWithDeliverables("active");
    await approve(seeded.deliverableIds[0]);

    expect(await approveDeliverable(seeded.deliverableIds[0])).toBe(0);
    expect(await deliverableRow(seeded.deliverableIds[0])).toMatchObject({
      approvedAt: APPROVED_AT,
    });
  });
});

describe("claimDeliverableForRelease", () => {
  it("claims only the approved deliverable of this line item", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId, siblingId] = seeded.deliverableIds;
    await approve(deliverableId);
    await approve(siblingId);
    const siblingBefore = await deliverableRow(siblingId);
    const before = Date.now();

    expect(
      await claimDeliverableForRelease(seeded.campaign.lineItemIds[0]),
    ).toBe(true);
    const { releaseClaimedAt } = await deliverableRow(deliverableId);
    expect(releaseClaimedAt?.getTime()).toBeGreaterThanOrEqual(before);
    expect(await deliverableRow(siblingId)).toEqual(siblingBefore);
  });

  it("refuses a pending deliverable and claims nothing", async () => {
    const seeded = await campaignWithDeliverables("active");
    const before = await allDeliverables();

    expect(
      await claimDeliverableForRelease(seeded.campaign.lineItemIds[0]),
    ).toBe(false);
    expect(await allDeliverables()).toEqual(before);
  });
});

describe("unapproveDeliverable", () => {
  it("returns only this approved deliverable to pending", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId, siblingId] = seeded.deliverableIds;
    await approve(deliverableId);
    await approve(siblingId);
    const siblingBefore = await deliverableRow(siblingId);

    expect(await unapproveDeliverable(deliverableId)).toBe(1);
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "pending",
      approvedAt: null,
    });
    expect(await deliverableRow(siblingId)).toEqual(siblingBefore);
  });

  it("matches the approval time when one is given", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId] = seeded.deliverableIds;
    await approve(deliverableId);

    expect(
      await unapproveDeliverable(deliverableId, new Date("2026-01-01")),
    ).toBe(0);
    expect(await unapproveDeliverable(deliverableId, APPROVED_AT)).toBe(1);
  });

  it.each([
    ["a recorded transfer", { stripeTransferId: "tr_seeded" }],
    ["an attempted transfer", { transferAttemptedAt: new Date() }],
  ])("returns 0 and keeps the approval after %s", async (_case, payout) => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId] = seeded.deliverableIds;
    await approve(deliverableId);
    await payoutOn(
      seeded.campaign.campaignId,
      seeded.campaign.lineItemIds[0],
      payout,
    );
    const before = await allDeliverables();

    expect(await unapproveDeliverable(deliverableId)).toBe(0);
    expect(await allDeliverables()).toEqual(before);
  });

  it("ignores a transfer on another line item", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId] = seeded.deliverableIds;
    await approve(deliverableId);
    await payoutOn(seeded.campaign.campaignId, seeded.campaign.lineItemIds[1], {
      stripeTransferId: "tr_seeded",
    });
    await payoutOn(seeded.campaign.campaignId, seeded.campaign.lineItemIds[0]);

    expect(await unapproveDeliverable(deliverableId)).toBe(1);
  });

  it("returns 0 once the release claimed the deliverable", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId] = seeded.deliverableIds;
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: {
        status: "approved",
        approvedAt: APPROVED_AT,
        releaseClaimedAt: new Date(),
      },
    });

    expect(await unapproveDeliverable(deliverableId)).toBe(0);
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "approved",
    });
  });

  it("returns 0 for a pending deliverable", async () => {
    const seeded = await campaignWithDeliverables("active");

    expect(await unapproveDeliverable(seeded.deliverableIds[0])).toBe(0);
  });
});

describe("getAdminDeliverableDetail", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getAdminDeliverableDetail(MISSING_ID)).toBeNull();
  });

  it("loads the deliverable with its link, channel, campaign, creator and payouts", async () => {
    const seeded = await campaignWithDeliverables("active", {
      creator: { channels: [] },
    });
    const [deliverableId] = seeded.deliverableIds;
    const creatorId = seeded.creator.creatorId;
    const later = await prisma.channel.create({
      data: {
        creatorId,
        platform: "instagram",
        handle: "@later",
        createdAt: new Date("2026-02-02T00:00:00.000Z"),
      },
    });
    const earlier = await prisma.channel.create({
      data: {
        creatorId,
        platform: "youtube",
        handle: "@earlier",
        url: "https://youtube.com/@earlier",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      },
    });
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: { channelId: earlier.id },
    });
    const link = await seedTrackedLink(deliverableId, "bcdf1234");
    const payout = await payoutOn(
      seeded.campaign.campaignId,
      seeded.campaign.lineItemIds[0],
    );
    const brand = await prisma.organization.findUniqueOrThrow({
      where: { id: seeded.brand.organizationId },
      select: { name: true },
    });

    const detail = await getAdminDeliverableDetail(deliverableId);

    expect(detail).toMatchObject({
      id: deliverableId,
      trackedLink: {
        id: link.id,
        slug: "bcdf1234",
        clickCount: 12,
        filteredClickCount: 9,
      },
      channel: {
        platform: "youtube",
        handle: "@earlier",
        url: "https://youtube.com/@earlier",
      },
      lineItem: {
        id: seeded.campaign.lineItemIds[0],
        campaign: {
          id: seeded.campaign.campaignId,
          name: seeded.campaign.name,
          currency: seeded.campaign.currency,
          status: "active",
          cancelledAt: null,
          archivedAt: null,
          brand: { organization: brand },
        },
        creator: {
          organizationId: seeded.creator.organizationId,
          currency: "EUR",
          payoutMode: "manual",
          organization: { name: seeded.creator.name },
          channels: [
            {
              id: earlier.id,
              platform: "youtube",
              handle: "@earlier",
              url: "https://youtube.com/@earlier",
            },
            {
              id: later.id,
              platform: "instagram",
              handle: "@later",
              url: null,
            },
          ],
        },
        payouts: [{ id: payout.id, selfBilledInvoice: null }],
      },
    });
  });
});

describe("getTrackedLinkDailyClicks", () => {
  it("returns this link's days from the given day on, oldest first", async () => {
    const seeded = await campaignWithDeliverables("active");
    const link = await seedTrackedLink(seeded.deliverableIds[0], "bcdf1234");
    await seedTrackedLink(seeded.deliverableIds[1], "bcdf5678");
    await prisma.trackedLinkDailyClicks.createMany({
      data: [
        {
          trackedLinkId: link.id,
          day: new Date("2026-02-04T00:00:00.000Z"),
          clickCount: 3,
          filteredClickCount: 1,
        },
        {
          trackedLinkId: link.id,
          day: new Date("2026-01-31T00:00:00.000Z"),
          clickCount: 9,
          filteredClickCount: 9,
        },
      ],
    });

    expect(
      await getTrackedLinkDailyClicks(
        link.id,
        new Date("2026-02-02T00:00:00.000Z"),
      ),
    ).toEqual([
      {
        day: new Date("2026-02-02T00:00:00.000Z"),
        clickCount: 7,
        filteredClickCount: 5,
      },
      {
        day: new Date("2026-02-04T00:00:00.000Z"),
        clickCount: 3,
        filteredClickCount: 1,
      },
    ]);
  });
});

describe("getDeliverablePublicationContext", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getDeliverablePublicationContext(MISSING_ID)).toBeNull();
  });

  it("flattens the channel, publication, creator, campaign and channels", async () => {
    const seeded = await campaignWithDeliverables("completed", {
      archived: true,
      creator: { channels: [{ platform: "youtube", handle: "@only" }] },
    });
    const [deliverableId] = seeded.deliverableIds;
    const channel = await prisma.channel.findFirstOrThrow({
      where: { creatorId: seeded.creator.creatorId },
    });
    const publishedAt = new Date("2026-01-02T08:00:00.000Z");
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: { channelId: channel.id, publishedAt },
    });

    expect(await getDeliverablePublicationContext(deliverableId)).toEqual({
      channelId: channel.id,
      publishedAt,
      creatorId: seeded.creator.creatorId,
      campaignStatus: "completed",
      campaignArchivedAt: ARCHIVED_AT,
      channels: [{ id: channel.id, platform: "youtube" }],
    });
  });
});

describe("creatorOwnsChannel", () => {
  it("is true only for the creator's own channel", async () => {
    const owner = await seedCreator();
    const other = await seedCreator();
    const channel = await prisma.channel.findFirstOrThrow({
      where: { creatorId: owner.creatorId },
    });

    expect(await creatorOwnsChannel(channel.id, owner.creatorId)).toBe(true);
    expect(await creatorOwnsChannel(channel.id, other.creatorId)).toBe(false);
    expect(await creatorOwnsChannel(MISSING_ID, owner.creatorId)).toBe(false);
  });
});

describe("updateDeliverableDescription", () => {
  it("rewrites only this description and keeps the deadline when none is given", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId, siblingId] = seeded.deliverableIds;
    const deadline = new Date("2026-11-20T00:00:00.000Z");
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: { deadline },
    });
    const siblingBefore = await deliverableRow(siblingId);

    expect(await updateDeliverableDescription(deliverableId, "New brief")).toBe(
      1,
    );
    expect(await deliverableRow(deliverableId)).toMatchObject({
      description: "New brief",
      deadline,
    });
    expect(await deliverableRow(siblingId)).toEqual(siblingBefore);
  });

  it("writes and clears the deadline", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId] = seeded.deliverableIds;
    const deadline = new Date("2026-11-20T00:00:00.000Z");

    await updateDeliverableDescription(deliverableId, "Brief", deadline);
    expect(await deliverableRow(deliverableId)).toMatchObject({ deadline });

    await updateDeliverableDescription(deliverableId, "Brief", null);
    expect(await deliverableRow(deliverableId)).toMatchObject({
      deadline: null,
    });
  });

  it("returns 0 for an unknown deliverable", async () => {
    expect(await updateDeliverableDescription(MISSING_ID, "New brief")).toBe(0);
  });
});

describe("getDeliverableTrackedLink", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getDeliverableTrackedLink(MISSING_ID)).toBeNull();
  });

  it("returns the link and the campaign lock state", async () => {
    const seeded = await campaignWithDeliverables("cancelled", {
      archived: true,
    });
    const [linked, unlinked] = seeded.deliverableIds;
    await seedTrackedLink(linked, "bcdf1234");

    expect(await getDeliverableTrackedLink(linked)).toEqual({
      trackedLink: {
        slug: "bcdf1234",
        destinationUrl: "https://brand.test/launch",
      },
      campaign: { status: "cancelled", archivedAt: ARCHIVED_AT },
    });
    expect(await getDeliverableTrackedLink(unlinked)).toEqual({
      trackedLink: null,
      campaign: { status: "cancelled", archivedAt: ARCHIVED_AT },
    });
  });
});

describe("mintTrackedLink", () => {
  it("creates the link with a fresh slug", async () => {
    const seeded = await campaignWithDeliverables("active");

    const link = await mintTrackedLink(
      seeded.deliverableIds[0],
      "https://brand.test/launch",
    );

    expect(link.slug).toMatch(/^[0-9bcdfghjklmnpqrstvwxyz]{8}$/);
    expect(link).toEqual({
      slug: link.slug,
      destinationUrl: "https://brand.test/launch",
    });
    expect(await allTrackedLinks()).toEqual([
      expect.objectContaining({
        deliverableId: seeded.deliverableIds[0],
        slug: link.slug,
        destinationUrl: "https://brand.test/launch",
      }),
    ]);
  });

  it("refuses a second link through the unique index without retrying", async () => {
    const seeded = await campaignWithDeliverables("active");
    await seedTrackedLink(seeded.deliverableIds[0], "bcdf1234");
    const before = await allTrackedLinks();

    await expect(
      mintTrackedLink(seeded.deliverableIds[0], "https://brand.test/other"),
    ).rejects.toThrow(new DeliverableAlreadyLinkedError());
    expect(await allTrackedLinks()).toEqual(before);
  });

  it("rethrows an error that is not a unique-index violation", async () => {
    await expect(
      mintTrackedLink("not-an-object-id", "https://brand.test"),
    ).rejects.toThrow(/Malformed ObjectID/);
    expect(await allTrackedLinks()).toEqual([]);
  });
});

describe("updateTrackedLinkDestination", () => {
  it("repoints only this link and returns 1", async () => {
    const seeded = await campaignWithDeliverables("active");
    const [deliverableId, siblingId] = seeded.deliverableIds;
    await seedTrackedLink(deliverableId, "bcdf1234");
    await seedTrackedLink(siblingId, "bcdf5678");

    expect(
      await updateTrackedLinkDestination(
        deliverableId,
        "https://brand.test/next",
      ),
    ).toBe(1);
    const links = await prisma.trackedLink.findMany({
      orderBy: { slug: "asc" },
      select: { slug: true, destinationUrl: true },
    });
    expect(links).toEqual([
      { slug: "bcdf1234", destinationUrl: "https://brand.test/next" },
      { slug: "bcdf5678", destinationUrl: "https://brand.test/launch" },
    ]);
  });

  it("returns 0 when the deliverable has no link", async () => {
    const seeded = await campaignWithDeliverables("active");

    expect(
      await updateTrackedLinkDestination(
        seeded.deliverableIds[0],
        "https://brand.test",
      ),
    ).toBe(0);
  });
});

describe.each([
  ["deleteTrackedLink", deleteTrackedLink],
  ["resetTrackedLinkClicks", resetTrackedLinkClicks],
])("%s", (_name, run) => {
  it("returns 0 and changes nothing when the deliverable has no link", async () => {
    const seeded = await campaignWithDeliverables("active");
    await seedTrackedLink(seeded.deliverableIds[1], "bcdf5678");
    const before = await allTrackedLinks();

    expect(await run(seeded.deliverableIds[0])).toBe(0);
    expect(await allTrackedLinks()).toEqual(before);
  });

  it("returns 1 and leaves another link alone", async () => {
    const seeded = await campaignWithDeliverables("active");
    await seedTrackedLink(seeded.deliverableIds[0], "bcdf1234");
    await seedTrackedLink(seeded.deliverableIds[1], "bcdf5678");
    const [, sibling] = await allTrackedLinks();

    expect(await run(seeded.deliverableIds[0])).toBe(1);
    expect(
      (await allTrackedLinks()).find((link) => link.id === sibling.id),
    ).toEqual(sibling);
  });
});
