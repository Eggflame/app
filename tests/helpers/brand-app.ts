import type { Browser, BrowserContext } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { BASE_URL } from "../setup/sandbox";
import { applySessionCookies, signInWithEmail } from "./auth";
import { prisma } from "./db";
import { seedBrand, seedCampaign, seedCreator, uniqueSuffix } from "./seed";

const DAY_MS = 24 * 60 * 60 * 1000;

export const BRAND_USER_PASSWORD = "Brand-Pass1!";

export interface SeededBrandUser {
  userId: string;
  email: string;
  name: string;
}

export async function seedBrandUser(
  organizationId: string,
): Promise<SeededBrandUser> {
  const suffix = uniqueSuffix();
  const email = `brand-user-${suffix}@example.com`;
  const name = "Robin Brandt";
  const user = await prisma.user.create({
    data: {
      email,
      name,
      role: "user",
      emailVerified: true,
      members: {
        create: { organizationId, role: "owner", createdAt: new Date() },
      },
    },
  });
  await prisma.account.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword(BRAND_USER_PASSWORD),
    },
  });
  return { userId: user.id, email, name };
}

export interface SeededBrandPortal {
  brandId: string;
  organizationId: string;
  brandName: string;
  user: SeededBrandUser;
  campaignId: string;
  campaignName: string;
}

export async function seedBrandPortal(): Promise<SeededBrandPortal> {
  const suffix = uniqueSuffix();
  const brand = await seedBrand({ name: `Portal Brand ${suffix}` });
  const creator = await seedCreator();
  const campaign = await seedCampaign(
    brand.brandId,
    [{ creatorId: creator.creatorId }],
    { name: `Portal Launch ${suffix}` },
  );
  const now = Date.now();
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: {
      status: "active",
      activatedAt: new Date(now - 2 * DAY_MS),
      startDate: new Date(now - 3 * DAY_MS),
      endDate: new Date(now + 27 * DAY_MS),
    },
  });
  const user = await seedBrandUser(brand.organizationId);

  return {
    brandId: brand.brandId,
    organizationId: brand.organizationId,
    brandName: brand.name,
    user,
    campaignId: campaign.campaignId,
    campaignName: campaign.name,
  };
}

export async function brandUserContext(
  browser: Browser,
  email: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL: BASE_URL });
  await applySessionCookies(
    context,
    await signInWithEmail(email, BRAND_USER_PASSWORD),
  );
  return context;
}
