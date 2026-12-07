import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import { getPlatformMembers } from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getPlatformMembers", () => {
  it("returns an empty array without querying members when no Platform exists", async () => {
    resolve(db.platform.findFirst, null);

    expect(await getPlatformMembers()).toEqual([]);
    expect(db.member.findMany).not.toHaveBeenCalled();
  });

  it("flattens member rows, taking the role off the user and the id off the member", async () => {
    const createdAt = new Date("2026-05-01T00:00:00.000Z");
    resolve(db.platform.findFirst, {
      organizationId: "org_admin",
    });
    resolve(db.member.findMany, [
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
    ]);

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
