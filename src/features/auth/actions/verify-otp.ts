"use server";

import { headers } from "next/headers";
import { verifyOtpSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { ActionError, actionClient } from "@/lib/safe-action";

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
