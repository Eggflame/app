import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  getBrandForMember,
  getPlatformByOrganizationId,
  hasPassword,
} from "./actor-db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("hasPassword", () => {
  it("looks for a credential account for the user", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });

    await hasPassword("usr_1");

    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: "usr_1", providerId: "credential" },
      select: { id: true },
    });
  });

  it("returns true when a credential account exists", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });
    expect(await hasPassword("usr_1")).toBe(true);
  });

  it("returns false when no credential account exists", async () => {
    resolve(db.account.findFirst, null);
    expect(await hasPassword("usr_1")).toBe(false);
  });
});
describe("getBrandForMember", () => {
  it("scopes by member userId and activeOrganizationId", async () => {
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", "org_brand");

    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organization: { members: { some: { userId: "usr_1" } } },
        organizationId: "org_brand",
      },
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

  it("omits organizationId filter when activeOrganizationId is absent", async () => {
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", null);

    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organization: { members: { some: { userId: "usr_1" } } },
      },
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
