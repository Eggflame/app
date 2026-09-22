"use server";

import { headers } from "next/headers";
import { saveCreatorOnboarding } from "@/features/creator-app/db";
import { completeOnboardingSchema } from "@/features/creator-app/onboarding-schema";
import { resolveChannelUrl } from "@/features/creators/channel-url";
import { auth } from "@/lib/auth";
import { creatorActionClient } from "@/lib/safe-action";

export const completeOnboardingAction = creatorActionClient
  .inputSchema(completeOnboardingSchema)
  .action(
    async ({
      parsedInput: { creatorName, yourName, country, channels },
      ctx: { creator, organization },
    }) => {
      await saveCreatorOnboarding({
        creatorId: creator.id,
        organizationId: organization.id,
        creatorName,
        country,
        channels: channels.map(({ platform, handle, url }) => ({
          platform,
          handle,
          url: resolveChannelUrl(platform, handle, url),
        })),
      });
      await auth.api.updateUser({
        body: { name: yourName },
        headers: await headers(),
      });
    },
  );
