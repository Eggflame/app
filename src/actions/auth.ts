"use server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { headers } from "next/headers";
import { z } from "zod";
import { ActionError, actionClient, authActionClient } from "./client";

const inputSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
  rememberMe: z.boolean().default(false),
});

export const loginAction = actionClient
  .inputSchema(inputSchema)
  .action(async ({ parsedInput }) => {
    const { email, password, rememberMe } = parsedInput;

    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (session?.user) {
      throw new ActionError("You are already logged in");
    }

    await auth.api.signInEmail({
      body: {
        email,
        password,
        rememberMe,
      },
    });

    logger.info("User logged in successfully");
  });

const verifyOtpSchema = z.object({
  email: z.email("Enter a valid email address"),
  otp: z.string().length(6, "OTP must be 6 digits"),
});

export const verifyOtpAction = actionClient
  .inputSchema(verifyOtpSchema)
  .action(async ({ parsedInput }) => {
    const { email, otp } = parsedInput;

    const result = await auth.api.signInEmailOTP({
      body: {
        email,
        otp,
      },
      headers: await headers(),
    });

    return result;
  });

const setPasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const setPasswordAction = authActionClient
  .inputSchema(setPasswordSchema)
  .action(async ({ parsedInput }) => {
    const { password } = parsedInput;

    await auth.api.setPassword({
      body: {
        newPassword: password,
      },
      headers: await headers(),
    });

    await auth.api.updateUser({
      body: {
        onboardingComplete: true,
      },
      headers: await headers(),
    });

    logger.info("Password set successfully");
  });

const baseOrganizationSchema = z.object({
  organizationId: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

const brandSchema = baseOrganizationSchema.extend({
  type: z.literal("brand"),
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

const creatorSchema = baseOrganizationSchema.extend({
  type: z.literal("creator"),
  linkedin: z.url("Invalid LinkedIn URL").optional().or(z.literal("")),
  youtube: z.url("Invalid YouTube URL").optional().or(z.literal("")),
  substack: z.url("Invalid Substack URL").optional().or(z.literal("")),
});

const organizationProfileSchema = z.discriminatedUnion("type", [
  brandSchema,
  creatorSchema,
]);

export const updateOrganizationProfileAction = authActionClient
  .inputSchema(organizationProfileSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { organizationId, name, slug, type, ...rest } = parsedInput;
    const { session } = ctx;

    if (session.activeOrganizationId !== organizationId) {
      throw new ActionError(
        "You are not authorized to update this organization",
      );
    }

    await auth.api.updateOrganization({
      body: {
        organizationId,
        data: {
          name,
          slug,
          type,
          onboardingComplete: true,
          metadata: {
            ...rest,
          },
        },
      },
      headers: await headers(),
    });

    logger.info("Organization profile updated successfully");
  });

const resendInvitationSchema = z.object({
  email: z.email("Invalid email address"),
});

export const resendInvitationAction = actionClient
  .inputSchema(resendInvitationSchema)
  .action(async ({ parsedInput }) => {
    const { email } = parsedInput;

    await auth.api.sendVerificationOTP({
      body: {
        email,
        type: "sign-in",
      },
      headers: await headers(),
    });

    logger.info(`Invitation resent to ${email}`);

    return {
      success: true,
    };
  });
