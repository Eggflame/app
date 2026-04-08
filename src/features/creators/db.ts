import type {
  ChannelPortfolioData,
  CreatorIdentityData,
} from "@/features/creators/schemas";
import { db } from "@/lib/prisma";

export async function getCreatorOnboardingState(
  organizationId: string,
  organizationMetadata: string | null,
  stripeAccountDetailsSubmitted: boolean,
) {
  const channels = await db.channel.findMany({
    where: { organizationId },
  });

  let channelPortfolio: ChannelPortfolioData | undefined;
  if (channels.length > 0) {
    channelPortfolio = {
      accounts: channels.map((c) => ({
        platform: c.platform,
        username: c.handle || "",
        profileUrl: c.url || "",
      })),
    };
  }

  let creatorIdentity: CreatorIdentityData | undefined;
  if (organizationMetadata) {
    const meta =
      typeof organizationMetadata === "string"
        ? JSON.parse(organizationMetadata)
        : organizationMetadata;

    if (meta?.niche) {
      creatorIdentity = {
        niche: meta.niche,
        bio: meta.bio || "",
        websiteUrl: meta.websiteUrl || "",
      };
    }
  }

  let initialStep = 0;
  if (creatorIdentity) {
    initialStep = 1;
    if (channelPortfolio) {
      initialStep = 2;
      if (stripeAccountDetailsSubmitted) {
        initialStep = 3;
      }
    }
  }

  return {
    initialStep,
    initialData: { creatorIdentity, channelPortfolio },
  };
}
