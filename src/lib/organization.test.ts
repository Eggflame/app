import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import { getBrandForMember } from "./organization";

beforeEach(() => {
  vi.clearAllMocks();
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
      select: expect.any(Object),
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
