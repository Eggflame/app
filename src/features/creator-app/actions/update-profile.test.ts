import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { updateUser: vi.fn() } },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { updateCountryAction } from "@/features/creator-app/actions/update-country";
import { updateCreatorNameAction } from "@/features/creator-app/actions/update-creator-name";
import { updateYourNameAction } from "@/features/creator-app/actions/update-your-name";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const organization = { id: "org_creator", name: "Sam Streams" };

function signInAsCreator(stripeAccountId: string | null = null) {
  setActor({
    role: "user",
    user: { id: "usr_sam", email: "sam@example.com", name: "Sam" },
    session: { activeOrganizationId: organization.id },
    platform: null,
  });
  resolve(db.creator.findFirst, {
    id: "crt_1",
    stripeAccountId,
    taxCountry: null,
    organization,
  });
}

describe("updateCreatorNameAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAsCreator();
  });

  it("renames the creator's own organization", async () => {
    resolve(db.organization.update, { ...organization, name: "Sam Studio" });

    const result = await updateCreatorNameAction({ name: "  Sam Studio " });

    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_creator" },
      data: { name: "Sam Studio" },
    });
    expect(result).toEqual({ data: { name: "Sam Studio" } });
  });

  it("rejects a name shorter than two characters", async () => {
    const result = await updateCreatorNameAction({ name: "S" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("rejects an admin", async () => {
    setActor({ role: "admin" });

    const result = await updateCreatorNameAction({ name: "Sam Studio" });

    expect(result).toEqual({ serverError: "Unauthorized" });
  });
});

describe("updateYourNameAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAsCreator();
    resolve(auth.api.updateUser, {});
  });

  it("updates the signed-in user's name", async () => {
    const result = await updateYourNameAction({ name: "Sam Rivera" });

    expect(auth.api.updateUser).toHaveBeenCalledWith({
      body: { name: "Sam Rivera" },
      headers: expect.any(Headers),
    });
    expect(result).toEqual({ data: { name: "Sam Rivera" } });
  });

  it("rejects a blank name", async () => {
    const result = await updateYourNameAction({ name: "   " });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });
});

describe("updateCountryAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.creator.update, {});
  });

  it("stores the country while no Stripe account exists", async () => {
    signInAsCreator();

    const result = await updateCountryAction({ country: "NL" });

    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { taxCountry: "NL" },
    });
    expect(result).toEqual({ data: { country: "NL" } });
  });

  it("refuses once a Stripe account exists", async () => {
    signInAsCreator("acct_1");

    const result = await updateCountryAction({ country: "NL" });

    expect(result).toEqual({
      serverError:
        "Your country is set by your Stripe account and can't be changed here.",
    });
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("rejects a country Stripe Connect does not support", async () => {
    signInAsCreator();

    const result = await updateCountryAction({ country: "KP" as never });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.update).not.toHaveBeenCalled();
  });
});
