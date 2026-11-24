import { describe, expect, it } from "vitest";
import { toPeopleRows } from "./people-rows";

const createdAt = new Date("2026-11-22T00:00:00.000Z");
const inviter = { id: "usr_admin", name: "Admin", email: "admin@x.dev" };

describe("toPeopleRows", () => {
  it("shows a member without a password as invited, not active", () => {
    const rows = toPeopleRows(
      [
        {
          id: "mem_maya",
          role: "owner",
          createdAt,
          user: {
            id: "usr_maya",
            name: "Maya Hoffmann",
            email: "maya@vectorbase.dev",
            role: "user",
            accounts: [{ id: "acc_1" }],
          },
        },
        {
          id: "mem_lena",
          role: "member",
          createdAt,
          user: {
            id: "usr_lena",
            name: "",
            email: "lena@vectorbase.dev",
            role: "user",
            accounts: [],
          },
        },
      ],
      [],
    );

    expect(rows.map((row) => [row.email, row.status])).toEqual([
      ["maya@vectorbase.dev", "active"],
      ["lena@vectorbase.dev", "invited"],
    ]);
  });

  it("keeps pending invitations and drops accepted ones", () => {
    const rows = toPeopleRows(
      [],
      [
        {
          id: "inv_1",
          email: "a@x.dev",
          role: "member",
          status: "pending",
          createdAt,
          expiresAt: createdAt,
          user: inviter,
        },
        {
          id: "inv_2",
          email: "b@x.dev",
          role: "member",
          status: "accepted",
          createdAt,
          expiresAt: createdAt,
          user: inviter,
        },
      ],
    );
    expect(rows.map((row) => [row.email, row.status])).toEqual([
      ["a@x.dev", "invited"],
    ]);
  });
});
