import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/lib/auth", () => ({
  auth: { api: { signInMagicLink: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminUpdateUserAction } from "@/features/auth/actions/admin-update-user";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { loggedText, resolve } from "@/test/helpers";

const OLD_EMAIL = "old@example.com";
const NEW_EMAIL = "new@example.com";

const VALID_INPUT = {
  userId: "usr_1",
  name: "Renamed User",
  email: NEW_EMAIL,
};

function stubUserLookups(
  options: {
    current?: { id: string; email: string } | null;
    byEmail?: { id: string } | null;
  } = {},
) {
  const { current = { id: "usr_1", email: OLD_EMAIL }, byEmail = null } =
    options;
  vi.mocked(db.user.findUnique).mockImplementation((async (args: {
    where: { id?: string; email?: string };
  }) => (args.where.id ? current : byEmail)) as never);
}

describe("adminUpdateUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubUserLookups();
    resolve(db.user.update, {});
    resolve(db.organization.updateMany, { count: 1 });
    resolve(db.member.findFirst, null);
    resolve(db.account.findFirst, null);
    resolve(auth.api.signInMagicLink, {});
  });

  it("updates only the name when the email is unchanged", async () => {
    const result = await adminUpdateUserAction({
      ...VALID_INPUT,
      email: OLD_EMAIL.toUpperCase(),
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Renamed User" },
    });
    expect(db.organization.updateMany).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("stores the new email lowercased and renames the owned organization", async () => {
    const result = await adminUpdateUserAction({
      ...VALID_INPUT,
      email: "New@Example.com",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Renamed User", email: NEW_EMAIL },
    });
    expect(db.organization.updateMany).toHaveBeenCalledWith({
      where: {
        name: OLD_EMAIL,
        members: { some: { userId: "usr_1", role: "owner" } },
      },
      data: { name: NEW_EMAIL },
    });
    const text = loggedText(logger);
    expect(text).not.toContain(OLD_EMAIL);
    expect(text).not.toContain(NEW_EMAIL);
  });

  it("matches and renames the organization within the name limit", async () => {
    const long = `${"a".repeat(64)}@${"b".repeat(60)}.io`;

    await adminUpdateUserAction({ ...VALID_INPUT, email: long });

    expect(db.organization.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: long.slice(0, 120) } }),
    );
  });

  it("finds the organization of a user whose old email exceeds the limit", async () => {
    const long = `${"a".repeat(64)}@${"b".repeat(60)}.io`;
    stubUserLookups({ current: { id: "usr_1", email: long } });

    await adminUpdateUserAction(VALID_INPUT);

    expect(db.organization.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ name: long.slice(0, 120) }),
      }),
    );
  });

  it("carries the placeholder name along when it is still the old email", async () => {
    await adminUpdateUserAction({ ...VALID_INPUT, name: OLD_EMAIL });

    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: NEW_EMAIL, email: NEW_EMAIL },
    });
  });

  it("keeps a real name the admin typed in the same save", async () => {
    await adminUpdateUserAction({ ...VALID_INPUT, name: "Nina Torres" });

    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Nina Torres", email: NEW_EMAIL },
    });
  });

  it("revokes the pending password reset links when the email changes", async () => {
    await adminUpdateUserAction(VALID_INPUT);

    expect(db.verification.deleteMany).toHaveBeenCalledWith({
      where: { value: "usr_1", identifier: { startsWith: "reset-password:" } },
    });
  });

  it("changes the email and revokes the reset links in one transaction", async () => {
    vi.mocked(db.user.update).mockReturnValueOnce("update-user" as never);
    vi.mocked(db.verification.deleteMany).mockReturnValueOnce(
      "delete-tokens" as never,
    );

    await adminUpdateUserAction(VALID_INPUT);

    expect(db.$transaction).toHaveBeenCalledExactlyOnceWith([
      "update-user",
      "delete-tokens",
    ]);
  });

  it("keeps the password reset links when the email is unchanged", async () => {
    await adminUpdateUserAction({ ...VALID_INPUT, email: OLD_EMAIL });

    expect(db.verification.deleteMany).not.toHaveBeenCalled();
  });

  it("re-sends the invitation when the user has no password", async () => {
    await adminUpdateUserAction(VALID_INPUT);

    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: {
        email: NEW_EMAIL,
        callbackURL: "/set-password",
        errorCallbackURL: "/invitation-expired?email=new%40example.com",
      },
      headers: expect.any(Headers),
    });
  });

  it("does not re-send the invitation when the user has a password", async () => {
    resolve(db.account.findFirst, { id: "acc_1" });

    await adminUpdateUserAction(VALID_INPUT);

    expect(db.user.update).toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("refuses a new email once the organization has a payment account", async () => {
    resolve(db.member.findFirst, { id: "mem_1" });

    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result).toEqual({
      serverError: "Email is locked once a payment account exists",
    });
    expect(db.member.findFirst).toHaveBeenCalledWith({
      where: {
        userId: "usr_1",
        organization: { creator: { stripeAccountId: { not: null } } },
      },
      select: { id: true },
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("returns an inline validation error when the email is taken", async () => {
    stubUserLookups({ byEmail: { id: "usr_2" } });

    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result.validationErrors).toEqual({
      email: { _errors: ["An account with this email already exists."] },
    });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("rejects a missing user", async () => {
    stubUserLookups({ current: null });

    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "User not found" });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("rejects an empty name at the schema boundary", async () => {
    const result = await adminUpdateUserAction({ ...VALID_INPUT, name: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await adminUpdateUserAction({
      ...VALID_INPUT,
      email: "not-an-email",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
