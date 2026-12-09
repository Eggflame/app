import { describe, expect, it } from "vitest";
import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { adminDuplicateCampaignAction } from "@/features/campaigns/actions/admin-duplicate-campaign";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { type ActorOverrides, setActor } from "@/test/actor";
import { major } from "@/test/helpers";
import { prisma } from "../../helpers/db";
import { fake } from "../stripe";
import { activeCampaign, campaignRows, draftCampaign } from "./scenario";

type Seeded = Awaited<ReturnType<typeof draftCampaign>>;

const actions: Record<
  string,
  {
    seed: () => Promise<Seeded>;
    run: (seeded: Seeded) => Promise<unknown>;
  }
> = {
  "create a campaign": {
    seed: () => draftCampaign(),
    run: ({ brand, creator }) =>
      adminCreateCampaignAction({
        brandId: brand.brandId,
        name: "Not allowed",
        status: "active",
        lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
      }),
  },
  "edit a draft": {
    seed: () => draftCampaign(),
    run: ({ campaignId, brand }) =>
      adminUpdateCampaignAction({
        id: campaignId,
        brandId: brand.brandId,
        data: { name: "Not allowed", platformFeeAmount: major(999) },
      }),
  },
  "delete a draft": {
    seed: () => draftCampaign(),
    run: ({ campaignId, brand }) =>
      adminDeleteCampaignAction({ id: campaignId, brandId: brand.brandId }),
  },
  "duplicate a campaign": {
    seed: () => draftCampaign(),
    run: ({ campaignId }) => adminDuplicateCampaignAction({ id: campaignId }),
  },
  "activate a campaign": {
    seed: () => draftCampaign(),
    run: ({ campaignId }) =>
      adminTransitionCampaignStatusAction({ campaignId, newStatus: "active" }),
  },
  "cancel a campaign": {
    seed: () => activeCampaign(),
    run: ({ campaignId }) =>
      adminTransitionCampaignStatusAction({
        campaignId,
        newStatus: "cancelled",
      }),
  },
  "archive a campaign": {
    seed: () => activeCampaign(),
    run: ({ campaignId }) =>
      adminSetCampaignArchivedAction({ campaignId, archived: true }),
  },
};

const actors: Record<string, ActorOverrides> = {
  "a signed-in non-admin": { role: "user" },
  "a signed-out visitor": { signedIn: false },
};

describe("invariant: a non-admin cannot run an admin money action", () => {
  describe.each(Object.entries(actors))("as %s", (_name, actor) => {
    it.each(Object.entries(actions))(
      "cannot %s",
      async (_action, { seed, run }) => {
        const seeded = await seed();
        const before = await campaignRows(seeded.campaignId);
        fake.services.clearTraffic();
        setActor(actor);

        const result = await run(seeded);

        expect(result).toEqual({ serverError: "Unauthorized" });
        expect(fake.services.requests()).toEqual([]);
        expect(await campaignRows(seeded.campaignId)).toEqual(before);
        expect(await prisma.campaign.count()).toBe(1);
      },
    );
  });

  it("lets a signed-in admin activate and cancel", async () => {
    const draft = await draftCampaign();

    const activated = await actions["activate a campaign"].run(draft);
    const cancelled = await actions["cancel a campaign"].run(draft);

    expect(activated).toMatchObject({ data: { status: "active" } });
    expect(cancelled).toMatchObject({ data: { status: "cancelled" } });
  });
});
