import { render } from "@react-email/render";
import type { ReactElement } from "react";
import { logger } from "./logger";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
}

interface EmailProvider {
  send(options: SendEmailOptions): Promise<void>;
}

// Logger provider for development
const LoggerProvider: EmailProvider = {
  async send({ to, subject, html }) {
    logger.info("----------------------------------------");
    logger.info(`📧 Sending Email to: ${to}`);
    logger.info(`Subject: ${subject}`);
    logger.info("Body follows:");
    logger.info(html);
    logger.info("----------------------------------------");
  },
};

// Main email client abstraction
export const email = {
  send: async (options: SendEmailOptions) => {
    // In the future, we can switch providers based on env vars
    // const provider = process.env.NODE_ENV === "production" ? ResendProvider : LoggerProvider;
    const provider = LoggerProvider;
    await provider.send(options);
  },

  // Helper to render React templates
  render: async (component: ReactElement) => {
    return await render(component);
  },
};
