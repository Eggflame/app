import { describe, expect, it } from "vitest";
import { requestInvitationLinkAction } from "@/features/auth/actions/request-invitation-link";
import { prisma } from "../../helpers/db";
import { seedCreator, seedCreatorOwner } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { invitationLinks } from "../team/scenario";

async function invitedUser(hasPassword = false) {
  const creator = await seedCreator();
  return await seedCreatorOwner(creator.organizationId, { hasPassword });
}

describe("requestInvitationLinkAction", () => {
  it("sends a fresh invitation to an account without a password", async () => {
    const user = await invitedUser();
    const logged = captureLogs();

    const result = await requestInvitationLinkAction({
      email: user.email.toUpperCase(),
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await invitationLinks(user.email)).toBe(1);
    expect(logged()).not.toMatch(new RegExp(user.email, "i"));
  });

  it("silently skips an account that already has a password", async () => {
    const user = await invitedUser(true);

    const result = await requestInvitationLinkAction({ email: user.email });

    expect(result).toEqual({ data: { success: true } });
    expect(await invitationLinks(user.email)).toBe(0);
  });

  it("silently skips an unknown email", async () => {
    const result = await requestInvitationLinkAction({
      email: "unknown@example.com",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await prisma.verification.count()).toBe(0);
  });

  it("allows three requests a minute for the same email", async () => {
    const user = await invitedUser();
    for (let index = 0; index < 3; index += 1) {
      await requestInvitationLinkAction({ email: user.email });
    }

    const result = await requestInvitationLinkAction({
      email: user.email.toUpperCase(),
    });

    expect(result).toEqual({
      serverError: "Too many requests. Please try again in a moment.",
    });
    expect(await invitationLinks(user.email)).toBe(3);
  });

  it("rejects an invalid email", async () => {
    const result = await requestInvitationLinkAction({ email: "nope" });

    expect(result).toHaveProperty("validationErrors");
    expect(await prisma.verification.count()).toBe(0);
  });
});
