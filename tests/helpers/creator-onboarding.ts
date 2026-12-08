import { type Browser, expect, type Page } from "@playwright/test";
import { CONTEXT_OPTIONS } from "../setup/sandbox";
import { prisma } from "./db";
import { waitForHydration } from "./ui";

const CREATOR_PASSWORD = "Creator-Pass1!";

export async function setPasswordFromInvitation(
  browser: Browser,
  email: string,
) {
  const invitation = await prisma.verification.findFirstOrThrow({
    where: {
      identifier: { startsWith: "magic-link:" },
      value: { contains: `"email":"${email}"` },
    },
  });
  const token = invitation.identifier.slice("magic-link:".length);

  const context = await browser.newContext(CONTEXT_OPTIONS);
  const creatorPage = await context.newPage();

  await creatorPage.goto(
    `/api/auth/magic-link/verify?token=${token}&callbackURL=${encodeURIComponent("/set-password")}&errorCallbackURL=${encodeURIComponent("/invitation-expired")}`,
  );
  await waitForHydration(creatorPage);
  await expect(creatorPage).toHaveURL(/\/set-password$/);
  await expect(creatorPage.getByLabel("Email")).toHaveValue(email);
  await expect(creatorPage.getByLabel("Email")).toBeDisabled();

  await creatorPage
    .getByLabel("Password", { exact: true })
    .fill(CREATOR_PASSWORD);
  await creatorPage.getByLabel("Confirm Password").fill(CREATOR_PASSWORD);
  await creatorPage.getByRole("button", { name: "Set Password" }).click();

  return { context, creatorPage };
}

export async function stubStripeHostedPages(creatorPage: Page) {
  await creatorPage.route("https://fake.stripe.local/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "Stripe onboarding" }),
  );
}
