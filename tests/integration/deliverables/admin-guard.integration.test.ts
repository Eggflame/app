import { describe, expect, it } from "vitest";
import {
  adminApproveDeliverableAction,
  adminBulkApproveDeliverablesAction,
  adminCreateTrackedLinkAction,
  adminDeleteTrackedLinkAction,
  adminEditDeliverableBriefAction,
  adminEditTrackedLinkDestinationAction,
  adminMarkDeliverablePublishedAction,
  adminResetTrackedLinkClicksAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { type ActorOverrides, setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import {
  allDeliverables,
  allTrackedLinks,
  campaignWithDeliverables,
  seedTrackedLink,
} from "./scenario";

type Seeded = { pending: string; approved: string; channelId: string };

const actions: Record<string, (seeded: Seeded) => Promise<unknown>> = {
  "approve a deliverable": ({ pending }) =>
    adminApproveDeliverableAction({ deliverableId: pending }),
  "approve deliverables in bulk": ({ pending }) =>
    adminBulkApproveDeliverablesAction({ deliverableIds: [pending] }),
  "un-approve a deliverable": ({ approved }) =>
    adminUnapproveDeliverableAction({ deliverableId: approved }),
  "edit a brief": ({ pending }) =>
    adminEditDeliverableBriefAction({
      deliverableId: pending,
      description: "Changed",
    }),
  "mark a deliverable published": ({ pending, channelId }) =>
    adminMarkDeliverablePublishedAction({
      deliverableId: pending,
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId,
    }),
  "create a tracked link": ({ pending }) =>
    adminCreateTrackedLinkAction({
      deliverableId: pending,
      destinationUrl: "https://brand.test/new",
    }),
  "edit a tracked link": ({ approved }) =>
    adminEditTrackedLinkDestinationAction({
      deliverableId: approved,
      destinationUrl: "https://brand.test/new",
    }),
  "delete a tracked link": ({ approved }) =>
    adminDeleteTrackedLinkAction({ deliverableId: approved }),
  "reset tracked link clicks": ({ approved }) =>
    adminResetTrackedLinkClicksAction({ deliverableId: approved }),
};

const actors: Record<string, ActorOverrides> = {
  "a signed-in non-admin": { role: "user" },
  "a signed-out visitor": { signedIn: false },
};

async function seed(): Promise<Seeded> {
  const seeded = await campaignWithDeliverables("active");
  const [pending, approved] = seeded.deliverableIds;
  await prisma.deliverable.update({
    where: { id: approved },
    data: { status: "approved", approvedAt: new Date() },
  });
  await seedTrackedLink(approved, "bcdf1234");
  const channel = await prisma.channel.findFirstOrThrow({
    where: { creatorId: seeded.creator.creatorId },
  });
  return { pending, approved, channelId: channel.id };
}

describe("invariant: only an admin changes a deliverable", () => {
  describe.each(Object.entries(actors))("as %s", (_name, actor) => {
    it.each(Object.entries(actions))("cannot %s", async (_action, run) => {
      const seeded = await seed();
      const deliverables = await allDeliverables();
      const links = await allTrackedLinks();
      setActor(actor);

      const result = await run(seeded);

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(await allDeliverables()).toEqual(deliverables);
      expect(await allTrackedLinks()).toEqual(links);
    });
  });
});
