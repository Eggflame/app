import { expect, it } from "vitest";
import { adminNavGroups } from "./nav-groups";

it("groups the admin links as Home, then Work, then Money", () => {
  expect(
    adminNavGroups.map((group) => [
      group.title,
      group.items.map((item) => [item.title, item.url]),
    ]),
  ).toEqual([
    [undefined, [["Home", "/admin"]]],
    [
      "Work",
      [
        ["Campaigns", "/admin/campaigns"],
        ["Brands", "/admin/brands"],
        ["Creators", "/admin/creators"],
      ],
    ],
    [
      "Money",
      [
        ["Invoices", "/admin/invoices"],
        ["Payouts", "/admin/payouts"],
      ],
    ],
  ]);
});
