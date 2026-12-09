import { describe, expect, it } from "vitest";
import { adminSavePlatformSettingsAction } from "@/features/platform/actions/admin-save-platform-settings";
import { getPlatformMembers } from "@/features/platform/db";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedOrganizationMember } from "../../helpers/seed";
import { ADMIN_EMAIL } from "../../setup/sandbox";

const fullAddress = {
  line1: "Eggstraat 1",
  line2: "Unit 4",
  city: "Amsterdam",
  state: "NH",
  postalCode: "1011AB",
  country: "NL",
};

async function platform() {
  const { id, organizationId, createdAt, updatedAt, ...settings } =
    await prisma.platform.findFirstOrThrow();
  return settings;
}

describe("adminSavePlatformSettingsAction", () => {
  it("saves a full settings payload", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "legal@eggflame.test",
      address: fullAddress,
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await platform()).toMatchObject({
      legalName: "Eggflame BV",
      contactEmail: "legal@eggflame.test",
      address: fullAddress,
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });
  });

  it("stores omitted optional address fields as null", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: {
        line1: "Eggstraat 1",
        city: "Amsterdam",
        postalCode: "1011AB",
        country: "NL",
      },
    });

    expect((await platform()).address).toEqual({
      line1: "Eggstraat 1",
      line2: null,
      city: "Amsterdam",
      state: null,
      postalCode: "1011AB",
      country: "NL",
    });
  });

  it("clears the optional fields when they are empty", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "legal@eggflame.test",
      address: fullAddress,
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "",
      taxId: "",
      taxIdType: "",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await platform()).toMatchObject({
      legalName: "Eggflame BV",
      contactEmail: null,
      address: null,
      taxId: null,
      taxIdType: null,
    });
  });

  it("treats a whitespace-only address as blank", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: fullAddress,
    });

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: { line1: "   ", city: "  " },
    });

    expect(result).toEqual({ data: { success: true } });
    expect((await platform()).address).toBeNull();
  });

  it("rejects a partly filled address and keeps the settings", async () => {
    const before = await platform();

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: { line1: "Eggstraat 1" },
    });

    expect(result).toEqual({
      serverError:
        "Address is incomplete. Fill all required address fields or leave them all blank.",
    });
    expect(await platform()).toEqual(before);
  });

  it("rejects an empty legal name", async () => {
    const before = await platform();

    const result = await adminSavePlatformSettingsAction({ legalName: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(await platform()).toEqual(before);
  });

  it("fails when no Platform row exists", async () => {
    await prisma.platform.deleteMany();

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
    });

    expect(result).toEqual({
      serverError:
        "No Platform row exists. Run `pnpm script:migrate-admin-org-to-platform` first.",
    });
    expect(await prisma.platform.count()).toBe(0);
  });

  it("refuses non-admins", async () => {
    const before = await platform();
    setActor({ role: "user" });

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await platform()).toEqual(before);
  });
});

describe("getPlatformMembers", () => {
  it("lists the members of the platform organization, newest first", async () => {
    const { organizationId } = await prisma.platform.findFirstOrThrow();
    const teammate = await seedOrganizationMember(organizationId, "member");
    const brand = await seedBrand();
    await seedOrganizationMember(brand.organizationId, "owner");
    await prisma.member.updateMany({
      where: { userId: teammate.userId },
      data: { createdAt: new Date(Date.now() + 60_000) },
    });
    await prisma.user.update({
      where: { id: teammate.userId },
      data: { emailVerified: false },
    });
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: ADMIN_EMAIL },
    });
    const members = await prisma.member.findMany({ where: { organizationId } });
    const memberId = (userId: string) =>
      members.find((member) => member.userId === userId)?.id;

    expect(await getPlatformMembers()).toEqual([
      {
        id: memberId(teammate.userId),
        userId: teammate.userId,
        name: "Seed member",
        email: teammate.email,
        emailVerified: false,
        role: "user",
        createdAt: expect.any(Date),
      },
      {
        id: memberId(admin.id),
        userId: admin.id,
        name: "Admin User",
        email: ADMIN_EMAIL,
        emailVerified: true,
        role: "admin",
        createdAt: expect.any(Date),
      },
    ]);
  });

  it("is empty when no Platform row exists", async () => {
    await prisma.platform.deleteMany();

    expect(await getPlatformMembers()).toEqual([]);
  });
});
