import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    platform: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    member: { findMany: vi.fn() },
  },
}));

import { db } from "@/lib/prisma";
import {
  getPlatform,
  getPlatformByOrganizationId,
  getPlatformMembers,
  updatePlatform,
} from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getPlatform", () => {
  it("returns the first (only) Platform row", async () => {
    vi.mocked(db.platform.findFirst).mockResolvedValue({
      id: "plat_1",
    } as never);

    expect(await getPlatform()).toEqual({ id: "plat_1" });
    expect(db.platform.findFirst).toHaveBeenCalledWith();
  });

  it("returns null when no Platform row exists", async () => {
    vi.mocked(db.platform.findFirst).mockResolvedValue(null as never);
    expect(await getPlatform()).toBeNull();
  });
});

describe("getPlatformByOrganizationId", () => {
  it("looks the Platform up by its organizationId", async () => {
    vi.mocked(db.platform.findUnique).mockResolvedValue({
      id: "plat_1",
    } as never);

    expect(await getPlatformByOrganizationId("org_admin")).toEqual({
      id: "plat_1",
    });
    expect(db.platform.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_admin" },
    });
  });
});

describe("updatePlatform", () => {
  it("updates by id and returns the row", async () => {
    vi.mocked(db.platform.update).mockResolvedValue({
      id: "plat_1",
      legalName: "Eggflame BV",
    } as never);

    const result = await updatePlatform("plat_1", { legalName: "Eggflame BV" });

    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_1" },
      data: { legalName: "Eggflame BV" },
    });
    expect(result).toEqual({ id: "plat_1", legalName: "Eggflame BV" });
  });
});

describe("getPlatformMembers", () => {
  it("returns an empty array without querying members when no Platform exists", async () => {
    vi.mocked(db.platform.findFirst).mockResolvedValue(null as never);

    expect(await getPlatformMembers()).toEqual([]);
    expect(db.member.findMany).not.toHaveBeenCalled();
  });

  it("queries members of the Platform org, newest first, with the user included", async () => {
    vi.mocked(db.platform.findFirst).mockResolvedValue({
      organizationId: "org_admin",
    } as never);
    vi.mocked(db.member.findMany).mockResolvedValue([] as never);

    await getPlatformMembers();

    expect(db.platform.findFirst).toHaveBeenCalledWith({
      select: { organizationId: true },
    });
    expect(db.member.findMany).toHaveBeenCalledWith({
      where: { organizationId: "org_admin" },
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            emailVerified: true,
            role: true,
          },
        },
      },
    });
  });

  it("flattens member rows, taking the role off the user and the id off the member", async () => {
    const createdAt = new Date("2026-05-01T00:00:00.000Z");
    vi.mocked(db.platform.findFirst).mockResolvedValue({
      organizationId: "org_admin",
    } as never);
    vi.mocked(db.member.findMany).mockResolvedValue([
      {
        id: "mem_1",
        role: "owner",
        createdAt,
        user: {
          id: "usr_1",
          name: "Ada",
          email: "ada@eggflame.com",
          emailVerified: true,
          role: "admin",
        },
      },
      {
        id: "mem_2",
        role: "member",
        createdAt,
        user: {
          id: "usr_2",
          name: "Grace",
          email: "grace@eggflame.com",
          emailVerified: false,
          role: null,
        },
      },
    ] as never);

    expect(await getPlatformMembers()).toEqual([
      {
        id: "mem_1",
        userId: "usr_1",
        name: "Ada",
        email: "ada@eggflame.com",
        emailVerified: true,
        role: "admin",
        createdAt,
      },
      {
        id: "mem_2",
        userId: "usr_2",
        name: "Grace",
        email: "grace@eggflame.com",
        emailVerified: false,
        role: null,
        createdAt,
      },
    ]);
  });
});
