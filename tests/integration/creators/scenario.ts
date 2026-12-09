import type { ConnectAccountSeed } from "../../fakes/stripe/accounts";
import { prisma } from "../../helpers/db";
import { seedCreator } from "../../helpers/seed";
import {
  CONNECT_WEBHOOK_SECRET,
  type ConnectEventType,
  connectAccountNotification,
  signStripePayload,
} from "../../helpers/webhooks";
import { fake } from "../stripe";

/** Posts a signed v2 account notification to the real Connect webhook route. */
export async function deliverAccountEvent(
  accountId: string,
  type: ConnectEventType = "v2.core.account.updated",
) {
  const { POST } = await import("@/app/api/stripe/webhook/connect/route");
  const body = JSON.stringify(connectAccountNotification(type, accountId));
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signStripePayload(body, timestamp, CONNECT_WEBHOOK_SECRET);
  const response = await POST(
    new Request("http://127.0.0.1/api/stripe/webhook/connect", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": `t=${timestamp},v1=${signature}`,
      },
      body,
    }),
  );
  return response.status;
}

/** A creator linked to a fake Connect account. */
export async function creatorWithAccount(seed: ConnectAccountSeed = {}) {
  const stripeAccountId = await fake.client.seedConnectAccount(seed);
  const creator = await seedCreator({ stripeAccountId, taxIdTypes: [] });
  return { ...creator, stripeAccountId };
}

export function account(id: string) {
  const found = fake.services.stripe.store.accounts.get(id);
  if (!found) throw new Error(`No fake account ${id}`);
  return found;
}

export async function creator(id: string) {
  return await prisma.creator.findUniqueOrThrow({ where: { id } });
}
