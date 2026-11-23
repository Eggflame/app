import { render } from "@react-email/render";
import { Tem } from "@scaleway/sdk";
import { createClient } from "@scaleway/sdk-client";
import type { ReactElement } from "react";
import { APP_NAME } from "@/config/app";
import { logger } from "./logger";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

interface EmailProvider {
  send(options: SendEmailOptions): Promise<void>;
}

const LoggerProvider: EmailProvider = {
  async send({ to, subject, html, text, replyTo }) {
    logger.info("----------------------------------------");
    logger.info(`📧 Sending Email to: ${to}`);
    logger.info(`Subject: ${subject}`);
    if (replyTo) logger.info(`Reply-To: ${replyTo}`);
    if (text) logger.info(text);
    logger.info("Body follows:");
    logger.info(html);
    logger.info("----------------------------------------");
  },
};

let transactionalEmailClient: InstanceType<typeof Tem.v1alpha1.API> | null =
  null;

const getClient = () => {
  if (!transactionalEmailClient) {
    const client = createClient({
      accessKey: process.env.SCW_ACCESS_KEY,
      secretKey: process.env.SCW_SECRET_KEY,
      defaultOrganizationId: process.env.SCW_DEFAULT_ORGANIZATION_ID,
      defaultProjectId: process.env.SCW_DEFAULT_PROJECT_ID,
      defaultRegion: "fr-par",
      defaultZone: "fr-par-1",
    });
    transactionalEmailClient = new Tem.v1alpha1.API(client);
  }
  return transactionalEmailClient;
};

const ScalewayProvider: EmailProvider = {
  async send({ to, subject, html, text, replyTo }) {
    try {
      const client = getClient();

      await client.createEmail({
        from: {
          email: "noreply@eggflame.com",
          name: APP_NAME,
        },
        to: [{ email: to }],
        subject: subject,
        text: text ?? html,
        html: html,
        ...(replyTo && {
          additionalHeaders: [{ key: "Reply-To", value: replyTo }],
        }),
      });
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to send email");
      throw new Error("Failed to send email", { cause: error });
    }
  },
};

// Scaleway is used whenever its credentials are present, regardless of
// NODE_ENV. Some hosts set NODE_ENV=development on deployed preview
// environments, so basing the switch on NODE_ENV would silently fall back
// to logging in environments that should be sending real mail. The logger
// provider only kicks in locally (no SCW keys configured).
const hasScalewayCreds = Boolean(
  process.env.SCW_ACCESS_KEY &&
    process.env.SCW_SECRET_KEY &&
    process.env.SCW_DEFAULT_PROJECT_ID,
);

export const email = {
  send: async (options: SendEmailOptions) => {
    const provider = hasScalewayCreds ? ScalewayProvider : LoggerProvider;
    await provider.send(options);
  },

  render: async (component: ReactElement) => {
    return await render(component);
  },
};
