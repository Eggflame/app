"use server";

import { z } from "zod";
import { getRatesForBase } from "@/lib/fx";
import { adminActionClient } from "@/lib/safe-action";

/**
 * Returns the latest FX rate map for `base` (e.g. EUR -> { USD: 1.08, ... }).
 * Used by the campaign line-items table to show a rough creator-currency
 * estimate next to each payout while the admin negotiates in the brand's
 * currency. Estimates are not authoritative — Stripe applies its own FX at
 * transfer time. Returns `null` rates if no source rates are available.
 */
export const getCampaignFxRatesAction = adminActionClient
  .inputSchema(z.object({ base: z.string().min(1) }))
  .action(async ({ parsedInput }) => {
    const rates = await getRatesForBase(parsedInput.base.toUpperCase());
    return { base: parsedInput.base.toUpperCase(), rates };
  });
