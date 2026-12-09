import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import { getBrandForMember, getPlatformByOrganizationId } from "./organization";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getBrandForMember", () => {
  it("scopes by member userId and activeOrganizationId", async () => {
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", "org_brand");

    expect(db.member.findMany).not.toHaveBeenCalled();
    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: "org_brand",
        organization: { members: { some: { userId: "usr_1" } } },
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        organizationId: true,
        stripeCustomerId: true,
        billingEmail: true,
        billingAddress: true,
        taxId: true,
        taxIdType: true,
        currency: true,
        paymentTerms: true,
        organization: { select: { id: true, name: true } },
      },
    });
  });

  it("narrows to the user's organizations when activeOrganizationId is absent", async () => {
    resolve(db.member.findMany, [
      { organizationId: "org_a" },
      { organizationId: "org_b" },
    ]);
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", null);

    expect(db.member.findMany).toHaveBeenCalledWith({
      where: { userId: "usr_1" },
      select: { organizationId: true },
    });
    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: { in: ["org_a", "org_b"] },
        organization: { members: { some: { userId: "usr_1" } } },
      },
      orderBy: { id: "asc" },
      select: expect.any(Object),
    });
  });
});

describe("getPlatformByOrganizationId", () => {
  it("looks the Platform up by its organizationId", async () => {
    resolve(db.platform.findUnique, {
      id: "plat_1",
    });

    expect(await getPlatformByOrganizationId("org_admin")).toEqual({
      id: "plat_1",
    });
    expect(db.platform.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_admin" },
    });
  });
});
