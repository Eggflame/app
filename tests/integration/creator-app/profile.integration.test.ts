import { describe, expect, it } from "vitest";
import { updateCountryAction } from "@/features/creator-app/actions/update-country";
import { updateCreatorNameAction } from "@/features/creator-app/actions/update-creator-name";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { signInAsMember } from "../members";
import {
  adminJoins,
  creatorRow,
  organizationName,
  signedInCreator,
} from "./scenario";

describe("updateCreatorNameAction", () => {
  it("renames only the creator's own organization, trimmed", async () => {
    const own = await signedInCreator({ name: "Sam Streams" });
    const other = await seedCreator({ name: "Kim Clips" });

    const result = await updateCreatorNameAction({ name: "  Sam Studio " });

    expect(result).toEqual({ data: { name: "Sam Studio" } });
    expect(await organizationName(own.organizationId)).toBe("Sam Studio");
    expect(await organizationName(other.organizationId)).toBe("Kim Clips");
  });

  it("rejects a name shorter than two characters and keeps the old one", async () => {
    const own = await signedInCreator({ name: "Sam Streams" });

    const result = await updateCreatorNameAction({ name: " S " });

    expect(result).toHaveProperty("validationErrors");
    expect(await organizationName(own.organizationId)).toBe("Sam Streams");
  });

  it("rejects an admin", async () => {
    const creator = await seedCreator({ name: "Sam Streams" });
    await adminJoins(creator.organizationId);

    const result = await updateCreatorNameAction({ name: "Sam Studio" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationName(creator.organizationId)).toBe("Sam Streams");
  });

  it("rejects a brand member", async () => {
    const brand = await seedBrand({ name: "Acme Snacks" });
    await signInAsMember(brand.organizationId);

    const result = await updateCreatorNameAction({ name: "Sam Studio" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationName(brand.organizationId)).toBe("Acme Snacks");
  });
});

describe("updateCountryAction", () => {
  it("stores the country of the signed-in creator only, while no Stripe account exists", async () => {
    const own = await signedInCreator({ taxCountry: "DE" });
    const other = await seedCreator({ taxCountry: "DE" });

    const result = await updateCountryAction({ country: "NL" });

    expect(result).toEqual({ data: { country: "NL" } });
    expect((await creatorRow(own.creatorId)).taxCountry).toBe("NL");
    expect((await creatorRow(other.creatorId)).taxCountry).toBe("DE");
  });

  it("refuses once a Stripe account exists", async () => {
    const own = await signedInCreator({
      taxCountry: "DE",
      stripeAccountId: "acct_seeded",
    });

    const result = await updateCountryAction({ country: "NL" });

    expect(result).toEqual({
      serverError:
        "Your country is set by your Stripe account and can't be changed here.",
    });
    expect((await creatorRow(own.creatorId)).taxCountry).toBe("DE");
  });

  it("rejects a country Stripe Connect does not support", async () => {
    const own = await signedInCreator({ taxCountry: "DE" });

    const result = await updateCountryAction({ country: "KP" as never });

    expect(result).toHaveProperty("validationErrors");
    expect((await creatorRow(own.creatorId)).taxCountry).toBe("DE");
  });

  it("rejects an admin", async () => {
    const creator = await seedCreator({ taxCountry: "DE" });
    await adminJoins(creator.organizationId);

    const result = await updateCountryAction({ country: "NL" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect((await creatorRow(creator.creatorId)).taxCountry).toBe("DE");
  });
});
