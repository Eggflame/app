import { describe, expect, it } from "vitest";
import { campaignDisplayStatus } from "./display-status";

describe("campaignDisplayStatus", () => {
  it("shows the stored status of a campaign that is not archived", () => {
    expect(campaignDisplayStatus({ status: "active", archived: false })).toBe(
      "active",
    );
    expect(campaignDisplayStatus({ status: "completed" })).toBe("completed");
  });

  it("shows archived in place of any stored status", () => {
    for (const status of ["active", "completed", "cancelled"]) {
      expect(campaignDisplayStatus({ status, archived: true })).toBe(
        "archived",
      );
    }
  });
});
