import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedCampaign,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../helpers/seed";
import { ADMIN_EMAIL } from "../setup/sandbox";

test.use({ viewport: { width: 375, height: 667 } });

const NOTIFICATION =
  "Self-billed invoice issuance failed for the autumn launch";

test.afterAll(async () => {
  await prisma.notification.deleteMany({ where: { title: NOTIFICATION } });
});

async function expectNoSidewaysScroll(page: Page) {
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll<HTMLElement>(
            '[data-slot="table-container"]',
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth)
          .map((el) => `${el.scrollWidth} > ${el.clientWidth}`),
      ),
    )
    .toEqual([]);
}

test("the payouts table fits a phone with the status under the creator", async ({
  page,
  stripe,
}) => {
  const creator = await seedCreatorWithVerifiedConnect(stripe, {
    name: "Maximiliane Hafenschmidt",
    currency: "usd",
  });
  await seedPayoutScenario(stripe, {
    creator,
    amountCents: 99_999_999,
    invoiceStatus: "paid",
    deliverableApproved: true,
  });

  await page.goto("/admin/payouts");

  await expectNoSidewaysScroll(page);
  const row = page.getByRole("row").filter({ hasText: creator.name });
  await expect(
    row.getByText("Ready to release").filter({ visible: true }),
  ).toBeVisible();
});

test("the notifications table fits a phone with the date under the text", async ({
  page,
}) => {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: ADMIN_EMAIL },
    select: { id: true },
  });
  await prisma.notification.create({
    data: {
      userId: admin.id,
      type: "self_billing_failed",
      title: NOTIFICATION,
      body: "No such account: acct_1QxYzAbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
      createdAt: new Date("2030-09-30T12:00:00Z"),
    },
  });

  await page.goto("/admin/notifications");

  await expectNoSidewaysScroll(page);
  const row = page.getByRole("row").filter({ hasText: NOTIFICATION });
  await expect(
    row.getByText("Sep 30, 2030").filter({ visible: true }),
  ).toBeVisible();
});

test("the draft campaigns table and a draft campaign fit a phone", async ({
  page,
  stripe,
}) => {
  const { brand, creator } = await seedPayoutScenario(stripe);
  const draft = await seedCampaign(
    brand.brandId,
    [{ creatorId: creator.creatorId, amountCents: 99_999_999 }],
    { name: "Draftcampaignwithoutanyspacesinitsverylongname" },
  );

  await page.goto("/admin/campaigns?status=draft");
  await expectNoSidewaysScroll(page);
  await expect(page.getByRole("main").getByText(draft.name)).toBeVisible();

  await page.goto(`/admin/campaigns/${draft.campaignId}`);
  await expectNoSidewaysScroll(page);
});
