import { pretty, render } from "@react-email/render";
import { PayoutReleasedEmail } from "@/emails/payout-released-email";
import { email } from "@/lib/email";
import { formatCurrency } from "@/lib/format";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

async function getCreatorEmail(creatorOrgId: string): Promise<string | null> {
  const member = await db.member.findFirst({
    where: { organizationId: creatorOrgId, role: "owner" },
    include: { user: { select: { email: true } } },
  });
  return member?.user.email ?? null;
}

/**
 * Sends the "payout released" email in the creator's settlement currency
 * (what Stripe actually credited via the Transfer's `destination_payment`).
 *
 * If the creator-currency fields are missing — which happens for legacy
 * payouts released before slice #135 wired the post-Transfer settlement
 * reader — falls back to the EUR transfer amount with a warn-level log so
 * we can spot legacy rows during the transition.
 */
export async function sendPayoutReleasedEmail({
  creatorId,
  campaignName,
  payoutId,
  creatorAmountCents,
  creatorCurrency,
  fallbackEurAmountCents,
}: {
  creatorId: string;
  campaignName: string;
  payoutId: string;
  creatorAmountCents: number | null;
  creatorCurrency: string | null;
  fallbackEurAmountCents: number;
}) {
  try {
    const creatorEmail = await getCreatorEmail(creatorId);
    if (!creatorEmail) {
      logger.warn(
        { creatorId, campaignName },
        "Could not find creator email for payout notification",
      );
      return;
    }

    let displayCents: number;
    let displayCurrency: string;
    if (creatorAmountCents != null && creatorCurrency) {
      displayCents = creatorAmountCents;
      displayCurrency = creatorCurrency;
    } else {
      logger.warn(
        { payoutId, creatorId, campaignName },
        "Payout missing creator-currency fields; falling back to EUR transfer amount in email",
      );
      displayCents = fallbackEurAmountCents;
      displayCurrency = "EUR";
    }

    const amount = formatCurrency(displayCents, displayCurrency);

    const html = await pretty(
      await render(PayoutReleasedEmail({ campaignName, amount })),
    );

    await email.send({
      to: creatorEmail,
      subject: `Your payout of ${amount} has been released`,
      html,
    });

    logger.info(
      { creatorEmail, campaignName, displayCents, displayCurrency },
      "Payout released email sent",
    );
  } catch (error) {
    logger.error(
      { error, creatorId, campaignName },
      "Failed to send payout released email",
    );
  }
}
