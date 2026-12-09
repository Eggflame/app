import { describe, expect, it } from "vitest";
import { updateAccountNameAction } from "@/features/account/actions/update-name";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { ADMIN_EMAIL } from "../../setup/sandbox";
import { signInAsMember } from "../members";

async function nameOf(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return user.name;
}

describe("updateAccountNameAction", () => {
  it("saves the trimmed name of a brand member", async () => {
    const brand = await seedBrand();
    const member = await signInAsMember(brand.organizationId);

    const result = await updateAccountNameAction({ name: "  Maya Hoffmann " });

    expect(result).toEqual({ data: { name: "Maya Hoffmann" } });
    expect(await nameOf(member.userId)).toBe("Maya Hoffmann");
  });

  it("saves the name of a creator member", async () => {
    const creator = await seedCreator();
    const member = await signInAsMember(creator.organizationId);

    const result = await updateAccountNameAction({ name: "Sam Rivera" });

    expect(result).toEqual({ data: { name: "Sam Rivera" } });
    expect(await nameOf(member.userId)).toBe("Sam Rivera");
  });

  it("saves the name of an admin", async () => {
    const result = await updateAccountNameAction({ name: "Ada Admin" });

    expect(result).toEqual({ data: { name: "Ada Admin" } });
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: ADMIN_EMAIL },
    });
    expect(admin.name).toBe("Ada Admin");
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Unauthorized" });
  });

  it("rejects a blank name and keeps the old one", async () => {
    const brand = await seedBrand();
    const member = await signInAsMember(brand.organizationId);
    const before = await nameOf(member.userId);

    const result = await updateAccountNameAction({ name: "   " });

    expect(result).toHaveProperty("validationErrors");
    expect(await nameOf(member.userId)).toBe(before);
  });
});
