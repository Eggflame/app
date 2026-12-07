import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/auth", () => ({ auth: { api: { updateUser: vi.fn() } } }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { grossCents } from "@/features/campaigns/invoice-totals";
import { completeOnboardingAction } from "@/features/creator-app/actions/complete-onboarding";
import type { CompleteOnboardingInput } from "@/features/creator-app/onboarding-schema";
import { deriveVatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";

const organization = { id: "org_creator", name: "sam@example.com" };
const creator = {
  id: "crt_1",
  stripeAccountId: null as string | null,
  taxCountry: null as string | null,
  taxIdTypes: [] as string[],
  selfBillingAgreedAt: null as Date | null,
};

const connectedCreator = {
  ...creator,
  stripeAccountId: "acct_1",
  taxCountry: "DE",
  taxIdTypes: ["eu_vat"],
  selfBillingAgreedAt: new Date("2026-01-15T09:00:00Z"),
};

const actAs = (row: typeof creator) => {
  vi.mocked(db.creator.findFirst).mockImplementation((async () => ({
    ...row,
    organization,
  })) as never);
};

const creatorUpdateData = () =>
  vi.mocked(db.creator.update).mock.calls[0]?.[0].data;

const input: CompleteOnboardingInput = {
  creatorName: "Sam Streams",
  yourName: "Sam Rivera",
  country: "NL",
  selfBillingAccepted: true,
  channels: [
    { platform: "youtube", handle: "samstreams", url: "" },
    { platform: "youtube", handle: "samshorts", url: "" },
  ],
};

let storedChannels: { creatorId: string; handle: string; url: string | null }[];

describe("completeOnboardingAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActor({
      role: "user",
      user: { id: "usr_sam", email: "sam@example.com" },
      session: { activeOrganizationId: organization.id },
      platform: null,
    });
    storedChannels = [];
    actAs(creator);
    vi.mocked(db.channel.deleteMany).mockImplementation((async () => {
      storedChannels = [];
    }) as never);
    vi.mocked(db.channel.createMany).mockImplementation((async (args: {
      data: typeof storedChannels;
    }) => {
      storedChannels.push(...args.data);
    }) as never);
  });

  it("saves the creator name, country and channels in one transaction and renames the user", async () => {
    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ data: undefined });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_creator" },
      data: { name: "Sam Streams" },
    });
    expect(auth.api.updateUser).toHaveBeenCalledWith({
      body: { name: "Sam Rivera" },
      headers: expect.any(Headers),
    });
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { taxCountry: "NL", selfBillingAgreedAt: expect.any(Date) },
    });
    expect(storedChannels).toEqual([
      {
        creatorId: "crt_1",
        platform: "youtube",
        handle: "samstreams",
        url: "https://youtube.com/@samstreams",
      },
      {
        creatorId: "crt_1",
        platform: "youtube",
        handle: "samshorts",
        url: "https://youtube.com/@samshorts",
      },
    ]);
  });

  it("stamps the agreement date on the server when the creator accepts", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));

    await completeOnboardingAction(input);

    vi.useRealTimers();
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: {
        taxCountry: "NL",
        selfBillingAgreedAt: new Date("2026-12-03T10:00:00Z"),
      },
    });
  });

  it("replaces the channels instead of duplicating them on a repeat", async () => {
    await completeOnboardingAction(input);
    await completeOnboardingAction(input);

    expect(storedChannels).toHaveLength(2);
  });

  it("trims names before saving", async () => {
    await completeOnboardingAction({
      ...input,
      creatorName: "  Sam Streams ",
      yourName: " Sam Rivera  ",
    });

    expect(db.organization.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: "Sam Streams" } }),
    );
    expect(auth.api.updateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { name: "Sam Rivera" } }),
    );
  });

  it.each([
    ["a blank creator name", { creatorName: "  " }],
    ["a country Stripe does not support", { country: "XX" }],
    ["no self-billing acceptance", { selfBillingAccepted: undefined }],
    ["a declined self-billing agreement", { selfBillingAccepted: false }],
    ["no channels", { channels: [] }],
    [
      "a channel without a handle",
      { channels: [{ platform: "youtube", handle: "", url: "" }] },
    ],
  ])("rejects %s without writing", async (_, override) => {
    const result = await completeOnboardingAction({
      ...input,
      ...override,
    } as CompleteOnboardingInput);

    expect(result).toHaveProperty("validationErrors");
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("rejects users whose organization owns no creator", async () => {
    vi.mocked(db.creator.findFirst).mockResolvedValue(null);

    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("a creator with a Stripe account cannot change their tax country through onboarding", async () => {
    actAs(connectedCreator);

    await completeOnboardingAction({ ...input, country: "NL" });

    expect(creatorUpdateData()?.taxCountry).toBeUndefined();
  });

  it("re-running onboarding keeps the first self-billing agreement date", async () => {
    actAs(connectedCreator);

    await completeOnboardingAction(input);

    expect(creatorUpdateData()?.selfBillingAgreedAt).toBeUndefined();
  });

  it("a creator without a Stripe account still sets their tax country in onboarding", async () => {
    await completeOnboardingAction({ ...input, country: "BE" });

    expect(creatorUpdateData()).toMatchObject({
      taxCountry: "BE",
      selfBillingAgreedAt: expect.any(Date),
    });
  });

  it("a payout released after a refused country change uses the original VAT treatment", async () => {
    actAs(connectedCreator);

    await completeOnboardingAction({ ...input, country: "NL" });

    const { taxCountry = connectedCreator.taxCountry } =
      creatorUpdateData() as {
        taxCountry?: string;
      };
    const stored = { ...connectedCreator, taxCountry };
    expect(deriveVatTreatment(stored)).toBe("reverse_charge");
    expect(grossCents(10_000, deriveVatTreatment(stored))).toBe(10_000);
  });

  it("rejects admins", async () => {
    setActor({ role: "admin" });

    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
