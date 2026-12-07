import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminUpdateOrganizationAction } from "@/features/admins/actions/admin-update-organization";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

describe("adminUpdateOrganizationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.organization.findUnique, {
      id: "org_1",
      name: "Old Name",
    });
    resolve(db.organization.update, {
      id: "org_1",
      name: "New Name",
    });
  });

  it("rejects a name shorter than 2 characters at the schema boundary", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "A",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a name longer than 120 characters at the schema boundary", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "a".repeat(121),
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("rejects an unknown organization", async () => {
    resolve(db.organization.findUnique, null);

    const result = await adminUpdateOrganizationAction({
      id: "org_x",
      name: "New Name",
    });

    expect(result?.serverError).toBe("Organization not found");
    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("updates only the name and returns the updated row", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "New Name",
    });

    expect(result).toEqual({ data: { id: "org_1", name: "New Name" } });
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { name: "New Name" },
    });
  });

  it("persists trimmed internal notes", async () => {
    resolve(db.organization.update, {
      id: "org_1",
      name: "New Name",
      internalNotes: "hello",
    });

    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "New Name",
      internalNotes: "  hello  ",
    });

    expect(result).toEqual({
      data: { id: "org_1", name: "New Name", internalNotes: "hello" },
    });
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { name: "New Name", internalNotes: "hello" },
    });
  });

  it("clears internal notes when the note is blank", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "New Name",
      internalNotes: "   ",
    });

    expect(result).toHaveProperty("data");
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { name: "New Name", internalNotes: null },
    });
  });

  it("clears internal notes when the note is null", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "New Name",
      internalNotes: null,
    });

    expect(result).toHaveProperty("data");
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { name: "New Name", internalNotes: null },
    });
  });
});
