import { describe, expect, it } from "vitest";
import {
  filterCampaignsByStatus,
  isArchivedOnlyFilter,
  matchesCampaignStatusFilter,
  selectedCampaignStatuses,
} from "./campaign-status-filter";

const active = { id: "active", status: "active", archived: false };
const completed = { id: "completed", status: "completed", archived: false };
const archivedCompleted = {
  id: "archived-completed",
  status: "completed",
  archived: true,
};
const archivedCancelled = {
  id: "archived-cancelled",
  status: "cancelled",
  archived: true,
};
const campaigns = [active, completed, archivedCompleted, archivedCancelled];

function statusFilter(value: string[]) {
  return [{ id: "status", value }];
}

describe("matchesCampaignStatusFilter", () => {
  it("shows only campaigns that are not archived when nothing is selected", () => {
    expect(matchesCampaignStatusFilter(active, [])).toBe(true);
    expect(matchesCampaignStatusFilter(archivedCompleted, [])).toBe(false);
  });

  it("matches a normal status only on campaigns that are not archived", () => {
    expect(matchesCampaignStatusFilter(completed, ["completed"])).toBe(true);
    expect(matchesCampaignStatusFilter(active, ["completed"])).toBe(false);
    expect(matchesCampaignStatusFilter(archivedCompleted, ["completed"])).toBe(
      false,
    );
  });

  it("matches archived campaigns of any status when Archived is selected", () => {
    expect(matchesCampaignStatusFilter(archivedCompleted, ["archived"])).toBe(
      true,
    );
    expect(matchesCampaignStatusFilter(archivedCancelled, ["archived"])).toBe(
      true,
    );
    expect(matchesCampaignStatusFilter(completed, ["archived"])).toBe(false);
  });

  it("matches the union of several selections", () => {
    const selected = ["active", "archived"];
    expect(matchesCampaignStatusFilter(active, selected)).toBe(true);
    expect(matchesCampaignStatusFilter(archivedCancelled, selected)).toBe(true);
    expect(matchesCampaignStatusFilter(completed, selected)).toBe(false);
  });
});

describe("filterCampaignsByStatus", () => {
  it("returns current campaigns without a status filter", () => {
    expect(filterCampaignsByStatus(campaigns, [])).toEqual([active, completed]);
  });

  it("ignores filters on other columns", () => {
    expect(
      filterCampaignsByStatus(campaigns, [{ id: "name", value: "x" }]),
    ).toEqual([active, completed]);
  });

  it("returns the union of several selections", () => {
    expect(
      filterCampaignsByStatus(campaigns, statusFilter(["active", "archived"])),
    ).toEqual([active, archivedCompleted, archivedCancelled]);
  });
});

describe("selectedCampaignStatuses", () => {
  it("reads the status selection and tolerates a malformed value", () => {
    expect(selectedCampaignStatuses(statusFilter(["draft"]))).toEqual([
      "draft",
    ]);
    expect(
      selectedCampaignStatuses([{ id: "status", value: "draft" }]),
    ).toEqual([]);
  });
});

describe("isArchivedOnlyFilter", () => {
  it("is true only when Archived is the single active filter", () => {
    expect(isArchivedOnlyFilter(statusFilter(["archived"]))).toBe(true);
    expect(isArchivedOnlyFilter(statusFilter(["archived", "active"]))).toBe(
      false,
    );
    expect(isArchivedOnlyFilter([])).toBe(false);
    expect(
      isArchivedOnlyFilter([
        ...statusFilter(["archived"]),
        { id: "name", value: "x" },
      ]),
    ).toBe(false);
  });
});
