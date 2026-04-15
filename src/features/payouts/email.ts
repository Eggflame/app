import { pretty, render } from "@react-email/render";
import { PayoutReleasedEmail } from "@/emails/payout-released-email";
import { email } from "@/lib/email";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const dashboardUrl = `${process.env.NEXT_PUBLIC_APP_URL}/dashboard`;

function formatEur(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}

async function getCreatorEmail(creatorOrgId: string): Promise<string | null> {
  const member = await db.member.findFirst({
    where: { organizationId: creatorOrgId, role: "owner" },
    include: { user: { select: { email: true } } },
  });
  return member?.user.email ?? null;
}

export async function sendPayoutReleasedEmail({
  creatorId,
  campaignName,
  amountCents,
}: {
  creatorId: string;
  campaignName: string;
  amountCents: number;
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

    const html = await pretty(
      await render(
        PayoutReleasedEmail({
          campaignName,
          amount: formatEur(amountCents),
          dashboardUrl,
        }),
      ),
    );

    await email.send({
      to: creatorEmail,
      subject: `Your payout of ${formatEur(amountCents)} has been released`,
      html,
    });

    logger.info(
      { creatorEmail, campaignName, amountCents },
      "Payout released email sent",
    );
  } catch (error) {
    logger.error(
      { error, creatorId, campaignName },
      "Failed to send payout released email",
    );
  }
}
