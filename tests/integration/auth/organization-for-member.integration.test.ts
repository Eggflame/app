import { describe, expect, it } from "vitest";
import { getBrandForMember, getCreatorForMember } from "@/lib/organization";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCreator,
  seedOrganizationMember,
} from "../../helpers/seed";

async function join(userId: string, organizationId: string) {
  await prisma.member.create({
    data: { organizationId, userId, role: "owner", createdAt: new Date() },
  });
}

async function userWithNoOrganization() {
  const user = await prisma.user.create({
    data: {
      name: "Loner",
      email: `loner-${Date.now()}-${Math.random()}@example.com`,
      role: "user",
    },
  });
  return user.id;
}

describe("getCreatorForMember", () => {
  it("finds the creator of the user's organization and no other", async () => {
    const creator = await seedCreator();
    await seedCreator();
    const { userId } = await seedOrganizationMember(
      creator.organizationId,
      "owner",
    );

    const found = await getCreatorForMember(userId, null);

    expect(found?.id).toBe(creator.creatorId);
    expect(found?.organization.id).toBe(creator.organizationId);
  });

  it("finds the creator of the active organization when the user is its member", async () => {
    const first = await seedCreator();
    const second = await seedCreator();
    const { userId } = await seedOrganizationMember(
      first.organizationId,
      "owner",
    );
    await join(userId, second.organizationId);

    expect((await getCreatorForMember(userId, second.organizationId))?.id).toBe(
      second.creatorId,
    );
    expect((await getCreatorForMember(userId, first.organizationId))?.id).toBe(
      first.creatorId,
    );
  });

  it("finds the first created creator when the user has two and none is active", async () => {
    const first = await seedCreator();
    const second = await seedCreator();
    const { userId } = await seedOrganizationMember(
      second.organizationId,
      "owner",
    );
    await join(userId, first.organizationId);

    expect((await getCreatorForMember(userId, undefined))?.id).toBe(
      first.creatorId,
    );
  });

  it("finds nothing for an active organization the user is not a member of", async () => {
    const own = await seedCreator();
    const other = await seedCreator();
    const { userId } = await seedOrganizationMember(
      own.organizationId,
      "owner",
    );

    expect(await getCreatorForMember(userId, other.organizationId)).toBeNull();
  });

  it("finds nothing for a member of a brand or of no organization", async () => {
    const brand = await seedBrand();
    const brandMember = await seedOrganizationMember(
      brand.organizationId,
      "owner",
    );

    expect(await getCreatorForMember(brandMember.userId, null)).toBeNull();
    expect(
      await getCreatorForMember(brandMember.userId, brand.organizationId),
    ).toBeNull();
    expect(
      await getCreatorForMember(await userWithNoOrganization(), null),
    ).toBeNull();
  });
});

describe("getBrandForMember", () => {
  it("finds the brand of the user's organization and no other", async () => {
    const brand = await seedBrand();
    await seedBrand();
    const { userId } = await seedOrganizationMember(
      brand.organizationId,
      "member",
    );

    const found = await getBrandForMember(userId, null);

    expect(found?.id).toBe(brand.brandId);
    expect(found?.organization).toEqual({
      id: brand.organizationId,
      name: brand.name,
    });
  });

  it("finds the first created brand when the user has two and none is active", async () => {
    const first = await seedBrand();
    const second = await seedBrand();
    const { userId } = await seedOrganizationMember(
      second.organizationId,
      "owner",
    );
    await join(userId, first.organizationId);

    expect((await getBrandForMember(userId, null))?.id).toBe(first.brandId);
    expect((await getBrandForMember(userId, second.organizationId))?.id).toBe(
      second.brandId,
    );
  });

  it("finds nothing for an active organization the user is not a member of", async () => {
    const own = await seedBrand();
    const other = await seedBrand();
    const { userId } = await seedOrganizationMember(
      own.organizationId,
      "owner",
    );

    expect(await getBrandForMember(userId, other.organizationId)).toBeNull();
  });

  it("finds nothing for a member of a creator or of no organization", async () => {
    const creator = await seedCreator();
    const creatorMember = await seedOrganizationMember(
      creator.organizationId,
      "owner",
    );

    expect(await getBrandForMember(creatorMember.userId, null)).toBeNull();
    expect(
      await getBrandForMember(await userWithNoOrganization(), null),
    ).toBeNull();
  });
});
