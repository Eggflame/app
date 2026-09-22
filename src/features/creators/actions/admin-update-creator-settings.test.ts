import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminUpdateCreatorSettingsAction } from "@/features/creators/actions/admin-update-creator-settings";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

describe("adminUpdateCreatorSettingsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.creator.findUnique, {
      id: "crt_1",
      organizationId: "org_1",
      stripeAccountId: null,
    });
    resolve(db.creator.update, {});
    resolve(db.member.findFirst, {
      user: { id: "usr_1", name: "Jo", email: "jo@devletters.io" },
    });
    resolve(db.user.update, {});
  });

  it("rejects an unknown creator", async () => {
    resolve(db.creator.findUnique, null);

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_missing",
      payoutMode: "auto",
    });

    expect(result).toEqual({ serverError: "Creator not found" });
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("resolves the creator by organization id", async () => {
    await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "manual",
    });

    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
    });
  });

  it.each([
    "auto",
    "manual",
  ] as const)("writes the %s payout mode against the creator id", async (payoutMode) => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { payoutMode },
    });
  });

  it("writes the tax country while no Stripe account exists", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      taxCountry: "DE",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { taxCountry: "DE" },
    });
  });

  it("refuses to change the country once a Stripe account exists", async () => {
    resolve(db.creator.findUnique, {
      id: "crt_1",
      organizationId: "org_1",
      stripeAccountId: "acct_1",
    });

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      taxCountry: "DE",
    });

    expect(result).toEqual({
      serverError: "Country is managed by Stripe once an account exists",
    });
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("rejects a country Stripe Connect does not support", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      taxCountry: "XX" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("renames the owner account", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      ownerName: "Jo Devletters",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.member.findFirst).toHaveBeenCalledWith({
      where: { organizationId: "org_1", role: "owner" },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Jo Devletters" },
    });
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("rejects an owner rename when the creator has no owner", async () => {
    resolve(db.member.findFirst, null);

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      ownerName: "Jo Devletters",
    });

    expect(result).toEqual({
      serverError: "This creator has no owner account yet",
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("rejects an unsupported payout mode", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "instant" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a missing organization id", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      payoutMode: "auto",
    } as never);

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "auto",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });
});
