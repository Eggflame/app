import { describe, expect, it } from "vitest";
import { formatBrandPaymentTerms, toBrandTeamRows } from "./settings";

describe("toBrandTeamRows", () => {
  it("marks passwordless members as pending and flags the current user", () => {
    const rows = toBrandTeamRows(
      [
        {
          id: "mem_1",
          createdAt: new Date("2026-10-01T00:00:00.000Z"),
          user: {
            id: "usr_maya",
            name: "Maya Hoffmann",
            email: "maya@vectorbase.dev",
            accounts: [{ id: "acc_1" }],
          },
        },
        {
          id: "mem_2",
          createdAt: new Date("2026-11-09T00:00:00.000Z"),
          user: {
            id: "usr_lena",
            name: "",
            email: "lena@vectorbase.dev",
            accounts: [],
          },
        },
      ],
      "usr_maya",
    );

    expect(rows).toEqual([
      {
        id: "mem_1",
        userId: "usr_maya",
        name: "Maya Hoffmann",
        email: "maya@vectorbase.dev",
        initials: "MH",
        isCurrentUser: true,
        isPending: false,
        invitedAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "mem_2",
        userId: "usr_lena",
        name: "",
        email: "lena@vectorbase.dev",
        initials: "L",
        isCurrentUser: false,
        isPending: true,
        invitedAt: new Date("2026-11-09T00:00:00.000Z"),
      },
    ]);
  });
});

describe("formatBrandPaymentTerms", () => {
  it("formats payment terms with default fallback", () => {
    expect(formatBrandPaymentTerms(30)).toBe("30 days after the invoice date");
    expect(formatBrandPaymentTerms(null)).toBe(
      "30 days after the invoice date",
    );
    expect(formatBrandPaymentTerms(1)).toBe("1 day after the invoice date");
    expect(formatBrandPaymentTerms(0)).toBe("Due on receipt");
  });
});
