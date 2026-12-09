import { describe, expect, it } from "vitest";
import { adminUpdateOrganizationAction } from "@/features/admins/actions/admin-update-organization";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand } from "../../helpers/seed";

const MISSING_ID = "000000000000000000000000";

async function organization(id: string) {
  const { name, internalNotes } = await prisma.organization.findUniqueOrThrow({
    where: { id },
  });
  return { name, internalNotes };
}

async function brandWithNotes(internalNotes: string | null) {
  const brand = await seedBrand({ name: "Old Name" });
  await prisma.organization.update({
    where: { id: brand.organizationId },
    data: { internalNotes },
  });
  return brand.organizationId;
}

describe("adminUpdateOrganizationAction", () => {
  it("renames the organization and keeps its notes", async () => {
    const id = await brandWithNotes("Pays late");

    const result = await adminUpdateOrganizationAction({
      id,
      name: "New Name",
    });

    expect(result?.data).toMatchObject({ id, name: "New Name" });
    expect(await organization(id)).toEqual({
      name: "New Name",
      internalNotes: "Pays late",
    });
  });

  it("stores trimmed internal notes and keeps the name", async () => {
    const id = await brandWithNotes(null);

    const result = await adminUpdateOrganizationAction({
      id,
      internalNotes: "  Pays late  ",
    });

    expect(result?.data).toMatchObject({ internalNotes: "Pays late" });
    expect(await organization(id)).toEqual({
      name: "Old Name",
      internalNotes: "Pays late",
    });
  });

  it.each([
    ["blank", "   "],
    ["null", null],
  ])("clears the internal notes when the note is %s", async (_, note) => {
    const id = await brandWithNotes("Pays late");

    await adminUpdateOrganizationAction({ id, internalNotes: note });

    expect(await organization(id)).toEqual({
      name: "Old Name",
      internalNotes: null,
    });
  });

  it.each([
    ["shorter than 2 characters", "A"],
    ["longer than 120 characters", "a".repeat(121)],
  ])("rejects a name %s", async (_, name) => {
    const id = await brandWithNotes(null);

    const result = await adminUpdateOrganizationAction({ id, name });

    expect(result).toHaveProperty("validationErrors");
    expect((await organization(id)).name).toBe("Old Name");
  });

  it("accepts a name of exactly 2 and of 120 characters", async () => {
    const id = await brandWithNotes(null);

    await adminUpdateOrganizationAction({ id, name: "AB" });
    expect((await organization(id)).name).toBe("AB");

    await adminUpdateOrganizationAction({ id, name: "a".repeat(120) });
    expect((await organization(id)).name).toBe("a".repeat(120));
  });

  it("rejects an unknown organization", async () => {
    const result = await adminUpdateOrganizationAction({
      id: MISSING_ID,
      name: "New Name",
    });

    expect(result).toEqual({ serverError: "Organization not found" });
  });

  it("refuses non-admins", async () => {
    const id = await brandWithNotes(null);
    setActor({ role: "user" });

    const result = await adminUpdateOrganizationAction({
      id,
      name: "New Name",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect((await organization(id)).name).toBe("Old Name");
  });
});
