"use server";
import { headers } from "next/headers";
import {
  loginSchema,
  resendInvitationSchema,
  verifyOtpSchema,
} from "@/features/auth/schemas/auth";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, actionClient } from "@/lib/server-actions";

export const loginAction = actionClient
  .inputSchema(loginSchema)
  .action(async ({ parsedInput }) => {
    const { email, password, rememberMe } = parsedInput;

    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (session?.user) {
      throw new ActionError("You are already logged in");
    }

    try {
      await auth.api.signInEmail({
        body: {
          email,
          password,
          rememberMe,
        },
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while logging in",
      );
    }

    logger.info("User logged in successfully");
  });

export const verifyOtpAction = actionClient
  .inputSchema(verifyOtpSchema)
  .action(async ({ parsedInput }) => {
    const { email, otp } = parsedInput;

    try {
      const result = await auth.api.signInEmailOTP({
        body: {
          email,
          otp,
        },
        headers: await headers(),
      });

      return result;
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while verifying OTP",
      );
    }
  });

export const resendInvitationAction = actionClient
  .inputSchema(resendInvitationSchema)
  .action(async ({ parsedInput }) => {
    const { email } = parsedInput;

    try {
      await auth.api.sendVerificationOTP({
        body: {
          email,
          type: "sign-in",
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while resending invitation",
      );
    }

    logger.info(`Invitation resent to ${email}`);

    return {
      success: true,
    };
  });
