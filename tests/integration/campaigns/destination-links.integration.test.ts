import { describe, expect, it, vi } from "vitest";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions/admin-campaign";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import type { UpdateCampaignInput } from "@/features/campaigns/schema";
import { adminDeleteTrackedLinkAction } from "@/features/deliverables/actions/admin-tracked-link";
import {
  mintMissingCampaignTrackedLinks,
  mintTrackedLinksTo,
} from "@/features/deliverables/campaign-links";
import { asCents, toMajor } from "@/lib/money";
import { major } from "@/test/helpers";
import { prisma } from "../../helpers/db";
import {
  activeCampaign,
  campaign,
  campaignRows,
  draftCampaign,
  stripeWrites,
} from "./scenario";

const DESTINATION = "https://brand.test/launch";
const SLUG = /^[0-9bcdfghjklmnpqrstvwxyz]{8}$/;

type Seeded = Awaited<ReturnType<typeof draftCampaign>>;

function save(seeded: Seeded, data: UpdateCampaignInput) {
  return adminUpdateCampaignAction({
    id: seeded.campaignId,
    brandId: seeded.brand.brandId,
    data,
  });
}

async function deliverableIds(campaignId: string) {
  const rows = await campaignRows(campaignId);
  return rows.lineItems.map((item) => {
    if (!item.deliverable) throw new Error("line item without deliverable");
    return item.deliverable.id;
  });
}

async function linksOf(campaignId: string) {
  const ids = await deliverableIds(campaignId);
  return await prisma.trackedLink.findMany({
    where: { deliverableId: { in: ids } },
    orderBy: { deliverableId: "asc" },
  });
}

async function formWithNewLine(seeded: Seeded): Promise<UpdateCampaignInput> {
  const rows = await campaignRows(seeded.campaignId);
  return {
    lineItems: [
      ...rows.lineItems.map((item) => ({
        id: item.id,
        description: item.description,
        amount: toMajor(asCents(item.amount)),
        creatorId: item.creatorId,
      })),
      {
        description: "Added later",
        amount: major(100),
        creatorId: seeded.creator.creatorId,
      },
    ],
  };
}

describe("a campaign destination mints the deliverable links", () => {
  it("gives every deliverable its own link to the destination in one save", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300, 200] });

    const result = await save(seeded, { destinationUrl: DESTINATION });

    expect(result.serverError).toBeUndefined();
    expect((await campaign(seeded.campaignId)).destinationUrl).toBe(
      DESTINATION,
    );
    const links = await linksOf(seeded.campaignId);
    expect(links.map((link) => link.deliverableId).sort()).toEqual(
      (await deliverableIds(seeded.campaignId)).sort(),
    );
    for (const link of links) {
      expect(link).toMatchObject({
        destinationUrl: DESTINATION,
        clickCount: 0,
        filteredClickCount: 0,
      });
      expect(link.slug).toMatch(SLUG);
    }
    expect(new Set(links.map((link) => link.slug)).size).toBe(3);
  });

  it("stores a bare domain with the https scheme, as a hand-minted link does", async () => {
    const seeded = await activeCampaign();

    await save(seeded, { destinationUrl: "brand.test/launch" });

    const [link] = await linksOf(seeded.campaignId);
    expect(link.destinationUrl).toBe(DESTINATION);
  });

  it("never calls Stripe for a destination-only save", async () => {
    const seeded = await draftCampaign({ amounts: [500, 300] });

    await save(seeded, { destinationUrl: DESTINATION });

    expect(stripeWrites()).toEqual([]);
    expect(await linksOf(seeded.campaignId)).toHaveLength(2);
  });

  it("refuses a destination that is not a web URL and mints nothing", async () => {
    const seeded = await activeCampaign();

    const result = await save(seeded, { destinationUrl: "not a url" });

    expect(result).toHaveProperty("validationErrors");
    expect(await linksOf(seeded.campaignId)).toEqual([]);
  });
});

describe("a deliverable added after the destination is set", () => {
  it("gets its link in the save that adds it", async () => {
    const seeded = await draftCampaign({ amounts: [500] });
    await save(seeded, { destinationUrl: DESTINATION });
    expect(await linksOf(seeded.campaignId)).toHaveLength(1);

    const result = await save(seeded, await formWithNewLine(seeded));

    expect(result.serverError).toBeUndefined();
    const ids = await deliverableIds(seeded.campaignId);
    expect(ids).toHaveLength(2);
    const links = await linksOf(seeded.campaignId);
    expect(links.map((link) => link.deliverableId).sort()).toEqual(
      [...ids].sort(),
    );
    expect(links.every((link) => link.destinationUrl === DESTINATION)).toBe(
      true,
    );
  });

  it("takes the link with it when the draft line item is removed", async () => {
    const seeded = await draftCampaign({ amounts: [500, 300] });
    await save(seeded, { destinationUrl: DESTINATION });
    const rows = await campaignRows(seeded.campaignId);
    const [kept] = rows.lineItems;

    await save(seeded, {
      lineItems: [
        {
          id: kept.id,
          description: kept.description,
          amount: toMajor(asCents(kept.amount)),
          creatorId: kept.creatorId,
        },
      ],
    });

    const links = await prisma.trackedLink.findMany();
    expect(links.map((link) => link.deliverableId)).toEqual([
      kept.deliverable?.id,
    ]);
  });
});

describe("a deliverable that already has a link", () => {
  it("keeps its slug, destination and clicks when the campaign destination is set", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300] });
    const [linkedId, siblingId] = await deliverableIds(seeded.campaignId);
    const own = await prisma.trackedLink.create({
      data: {
        deliverableId: linkedId,
        slug: "bcdf1234",
        destinationUrl: "https://brand.test/own",
        clickCount: 12,
        filteredClickCount: 9,
      },
    });

    await save(seeded, { destinationUrl: DESTINATION });

    expect(
      await prisma.trackedLink.findUniqueOrThrow({
        where: { deliverableId: linkedId },
      }),
    ).toEqual(own);
    expect(
      await prisma.trackedLink.findUniqueOrThrow({
        where: { deliverableId: siblingId },
      }),
    ).toMatchObject({ destinationUrl: DESTINATION });
  });

  it("keeps its link when the campaign destination changes later", async () => {
    const seeded = await activeCampaign();
    await save(seeded, { destinationUrl: DESTINATION });
    const [before] = await linksOf(seeded.campaignId);

    await save(seeded, { destinationUrl: "https://brand.test/other" });

    expect(await linksOf(seeded.campaignId)).toEqual([before]);
  });
});

describe("a campaign with no destination", () => {
  it("makes no link row, so its deliverables stay not tracked", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300] });

    await save(seeded, { brief: "New brief" });

    expect(await prisma.trackedLink.count()).toBe(0);
    const deliverables = await prisma.deliverable.findMany({
      where: { id: { in: await deliverableIds(seeded.campaignId) } },
      select: { trackedLink: true },
    });
    expect(deliverables).toEqual([
      { trackedLink: null },
      { trackedLink: null },
    ]);
  });

  it("mints nothing more after the destination is cleared", async () => {
    const seeded = await draftCampaign({ amounts: [500] });
    await save(seeded, { destinationUrl: DESTINATION });
    await save(seeded, { destinationUrl: null });

    await save(seeded, await formWithNewLine(seeded));

    expect((await campaign(seeded.campaignId)).destinationUrl).toBeNull();
    expect(await prisma.trackedLink.count()).toBe(1);
  });
});

describe("minting is idempotent", () => {
  it("a second save makes no second link", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300] });
    await save(seeded, { destinationUrl: DESTINATION });
    const before = await linksOf(seeded.campaignId);

    const again = await save(seeded, { destinationUrl: DESTINATION });

    expect(again.serverError).toBeUndefined();
    expect(await linksOf(seeded.campaignId)).toEqual(before);
  });

  it("two saves at once give each deliverable one link and both succeed", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300, 200] });

    const results = await Promise.all([
      save(seeded, { destinationUrl: DESTINATION }),
      save(seeded, { destinationUrl: DESTINATION }),
    ]);

    expect(results.map((result) => result.serverError)).toEqual([
      undefined,
      undefined,
    ]);
    const links = await linksOf(seeded.campaignId);
    expect(links).toHaveLength(3);
    expect(new Set(links.map((link) => link.deliverableId)).size).toBe(3);
  });

  it("two top-ups that both read the deliverables as unlinked mint each link once", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300, 200] });
    await prisma.campaign.update({
      where: { id: seeded.campaignId },
      data: { destinationUrl: DESTINATION },
    });

    const minted = await Promise.all([
      mintMissingCampaignTrackedLinks(seeded.campaignId),
      mintMissingCampaignTrackedLinks(seeded.campaignId),
    ]);

    expect(minted[0] + minted[1]).toBe(3);
    expect(await linksOf(seeded.campaignId)).toHaveLength(3);
  });

  it("a mint that finds the deliverable linked since the read keeps that link and goes on", async () => {
    const seeded = await activeCampaign({ amounts: [500, 300] });
    const [linkedId, unlinkedId] = await deliverableIds(seeded.campaignId);
    const own = await prisma.trackedLink.create({
      data: {
        deliverableId: linkedId,
        slug: "bcdf1234",
        destinationUrl: "https://brand.test/own",
      },
    });

    const minted = await mintTrackedLinksTo(
      [linkedId, unlinkedId],
      DESTINATION,
    );

    expect(minted).toBe(1);
    expect(
      await prisma.trackedLink.findUniqueOrThrow({
        where: { deliverableId: linkedId },
      }),
    ).toEqual(own);
    expect(
      await prisma.trackedLink.findUniqueOrThrow({
        where: { deliverableId: unlinkedId },
      }),
    ).toMatchObject({ destinationUrl: DESTINATION });
  });
});

describe("a link deleted by hand on a campaign with a destination", () => {
  it("comes back with a new slug on the next save", async () => {
    const seeded = await activeCampaign();
    await save(seeded, { destinationUrl: DESTINATION });
    const [deliverableId] = await deliverableIds(seeded.campaignId);
    const [before] = await linksOf(seeded.campaignId);
    await adminDeleteTrackedLinkAction({ deliverableId });
    expect(await linksOf(seeded.campaignId)).toEqual([]);

    await save(seeded, { brief: "New brief" });

    const [after] = await linksOf(seeded.campaignId);
    expect(after).toMatchObject({ deliverableId, destinationUrl: DESTINATION });
    expect(after.slug).not.toBe(before.slug);
  });
});

describe("minting is refused where a hand mint is", () => {
  it("an archived campaign refuses the destination and mints nothing", async () => {
    const seeded = await activeCampaign();
    await prisma.campaign.update({
      where: { id: seeded.campaignId },
      data: { archivedAt: new Date("2026-03-01T00:00:00.000Z") },
    });

    const result = await save(seeded, { destinationUrl: DESTINATION });

    expect(result).toEqual({ serverError: LOCKED_CAMPAIGN_MESSAGE });
    expect((await campaign(seeded.campaignId)).destinationUrl).toBeNull();
    expect(await prisma.trackedLink.count()).toBe(0);
  });

  it("a notes save on an archived campaign with a destination mints nothing", async () => {
    const seeded = await activeCampaign();
    await prisma.campaign.update({
      where: { id: seeded.campaignId },
      data: {
        destinationUrl: DESTINATION,
        archivedAt: new Date("2026-03-01T00:00:00.000Z"),
      },
    });

    const result = await save(seeded, { internalNotes: "Archived note" });

    expect(result.serverError).toBeUndefined();
    expect(await prisma.trackedLink.count()).toBe(0);
  });

  it("a missing short-link base URL saves nothing and mints nothing", async () => {
    const seeded = await activeCampaign();
    vi.stubEnv("SHORT_LINK_BASE_URL", "");
    try {
      const result = await save(seeded, { destinationUrl: DESTINATION });

      expect(result).toEqual({
        serverError: "Something went wrong while executing the operation.",
      });
    } finally {
      vi.unstubAllEnvs();
    }
    expect((await campaign(seeded.campaignId)).destinationUrl).toBeNull();
    expect(await prisma.trackedLink.count()).toBe(0);
  });
});
