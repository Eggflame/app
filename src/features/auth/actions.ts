"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  deleteSessionByToken,
  deleteSessionsByUserId,
  updateUser,
} from "@/features/auth/db";
import {
  loginSchema,
  resendInvitationSchema,
  setPasswordSchema,
  updateUserSchema,
  verifyOtpSchema,
} from "@/features/auth/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import {
  ActionError,
  actionClient,
  adminActionClient,
  authActionClient,
} from "@/lib/server-actions";

// --- auth actions ---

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

// --- user actions ---

export const setPasswordAction = authActionClient
  .inputSchema(setPasswordSchema)
  .action(async ({ parsedInput }) => {
    const { password } = parsedInput;

    try {
      await auth.api.setPassword({
        body: {
          newPassword: password,
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while setting password",
      );
    }

    logger.info("Password set successfully");
  });

// --- admin actions ---

export const adminUpdateUserAction = adminActionClient
  .inputSchema(updateUserSchema)
  .action(async ({ parsedInput }) => {
    const { userId, name, role } = parsedInput;

    await updateUser(userId, { name });

    await auth.api.setRole({
      body: { userId, role },
      headers: await headers(),
    });

    return { success: true };
  });

export const adminDeleteUserAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.removeUser({
      body: { userId: parsedInput.userId },
      headers: await headers(),
    });

    return { success: true };
  });

export const adminRevokeSessionAction = adminActionClient
  .inputSchema(z.object({ sessionToken: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionByToken(parsedInput.sessionToken);

    return { success: true };
  });

export const adminRevokeAllUserSessionsAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionsByUserId(parsedInput.userId);

    return { success: true };
  });
