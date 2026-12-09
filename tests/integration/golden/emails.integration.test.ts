import { render } from "@react-email/render";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvitationEmail } from "@/emails/invitation-email";
import { ResetPasswordEmail } from "@/emails/reset-password-email";
import { auth } from "@/lib/auth";
import { email } from "@/lib/email";
import { expectGolden, Stabilizer } from "./golden";

const SAMPLE_URL = "https://app.eggflame.com/sample-link?token=sample-token";

async function sentBy(trigger: () => Promise<unknown>) {
  const send = vi.spyOn(email, "send").mockResolvedValue(undefined);
  try {
    await trigger();
    expect(send).toHaveBeenCalledTimes(1);
    return send.mock.calls[0][0];
  } finally {
    send.mockRestore();
  }
}

function mask(html: string) {
  return new Stabilizer()
    .text(html)
    .replace(/token=[^"&\s<]+/g, "token=<token>")
    .replace(/reset-password\/[^"?\s<]+/g, "reset-password/<token>");
}

describe("the emails the app sends", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-03-01T12:00:00Z"),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("the sign-in invitation, as sent by Better Auth", async () => {
    const sent = await sentBy(() =>
      auth.api.signInMagicLink({
        body: { email: "invited@golden.test", callbackURL: "/" },
        headers: new Headers(),
      }),
    );

    await expectGolden(
      "email-invitation.json",
      `${JSON.stringify(
        { to: sent.to, subject: sent.subject, replyTo: sent.replyTo ?? null },
        null,
        2,
      )}\n`,
    );
    await expectGolden("email-invitation.html", `${mask(sent.html)}\n`);
  });

  it("the password reset, as sent by Better Auth", async () => {
    const created = await auth.api.createUser({
      body: {
        name: "Golden",
        email: "reset@golden.test",
        password: "IntegrationPassword1!",
        role: "user",
      },
    });
    const { db } = await import("@/lib/prisma");
    await db.user.update({
      where: { id: created.user.id },
      data: { emailVerified: true },
    });

    const sent = await sentBy(() =>
      auth.api.requestPasswordReset({
        body: { email: "reset@golden.test", redirectTo: "/reset-password" },
        headers: new Headers(),
      }),
    );

    await expectGolden(
      "email-reset-password.json",
      `${JSON.stringify(
        { to: sent.to, subject: sent.subject, replyTo: sent.replyTo ?? null },
        null,
        2,
      )}\n`,
    );
    await expectGolden("email-reset-password.html", `${mask(sent.html)}\n`);
  });

  it("the plain text of each email", async () => {
    await expectGolden(
      "email-invitation.txt",
      `${await render(InvitationEmail({ url: SAMPLE_URL }), { plainText: true })}\n`,
    );
    await expectGolden(
      "email-reset-password.txt",
      `${await render(ResetPasswordEmail({ url: SAMPLE_URL }), { plainText: true })}\n`,
    );
  });
});
