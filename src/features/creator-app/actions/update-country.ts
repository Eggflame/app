"use server";

import { countrySchema } from "@/features/creator-app/schema";
import { updateCreatorStripeAccountFields } from "@/features/creators/db";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const updateCountryAction = creatorActionClient
  .inputSchema(countrySchema)
  .action(async ({ parsedInput, ctx }) => {
    if (ctx.creator.stripeAccountId) {
      throw new ActionError(
        "Your country is set by your Stripe account and can't be changed here.",
      );
    }
    await updateCreatorStripeAccountFields(ctx.creator.id, {
      taxCountry: parsedInput.country,
    });
    return { country: parsedInput.country };
  });
