import { describe, expect, it } from "vitest";
import { updateCreatorNameAction } from "@/features/creator-app/actions/update-creator-name";
import { prisma } from "../../helpers/db";
import { seedCreator } from "../../helpers/seed";
import { switchActiveOrganization } from "../session";
import { organizationName, signedInCreator } from "./scenario";

describe("a member of two creator organizations", () => {
  it("changes only the organization that is active in the session", async () => {
    const first = await signedInCreator();
    const second = await seedCreator();
    await prisma.member.create({
      data: {
        organizationId: second.organizationId,
        userId: first.member.userId,
        role: "owner",
        createdAt: new Date(),
      },
    });
    const firstName = await organizationName(first.organizationId);

    await switchActiveOrganization(second.organizationId);
    const result = await updateCreatorNameAction({ name: "Second Renamed" });

    expect(result).toEqual({ data: { name: "Second Renamed" } });
    expect(await organizationName(second.organizationId)).toBe(
      "Second Renamed",
    );
    expect(await organizationName(first.organizationId)).toBe(firstName);

    await switchActiveOrganization(first.organizationId);
    await updateCreatorNameAction({ name: "First Renamed" });

    expect(await organizationName(first.organizationId)).toBe("First Renamed");
    expect(await organizationName(second.organizationId)).toBe(
      "Second Renamed",
    );
  });

  it("is refused once removed from the organization that is still active in the session", async () => {
    const first = await signedInCreator();
    const second = await seedCreator();
    await prisma.member.create({
      data: {
        organizationId: second.organizationId,
        userId: first.member.userId,
        role: "owner",
        createdAt: new Date(),
      },
    });
    await switchActiveOrganization(second.organizationId);
    await prisma.member.deleteMany({
      where: {
        organizationId: second.organizationId,
        userId: first.member.userId,
      },
    });
    const secondName = await organizationName(second.organizationId);
    const firstName = await organizationName(first.organizationId);

    const result = await updateCreatorNameAction({ name: "Hijacked" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationName(second.organizationId)).toBe(secondName);
    expect(await organizationName(first.organizationId)).toBe(firstName);
  });
});
