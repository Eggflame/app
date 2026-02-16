"use server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { setPasswordSchema } from "@/lib/validations/user";
import { headers } from "next/headers";
import { ActionError, authActionClient } from "./client";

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
    } catch (error: any) {
      throw new ActionError(
        error.message || "Something went wrong while setting password",
      );
    }

    try {
      await auth.api.updateUser({
        body: {
          onboardingComplete: true,
        },
        headers: await headers(),
      });
    } catch (error: any) {
      throw new ActionError(
        error.message || "Something went wrong while updating user",
      );
    }

    logger.info("Password set successfully");
  });
