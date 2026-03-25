import { z } from "zod";

// --- auth schemas ---

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
  rememberMe: z.boolean().default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const verifyOtpSchema = z.object({
  email: z.email("Enter a valid email address"),
  otp: z.string().length(6, "OTP must be 6 digits"),
});

export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const resendInvitationSchema = z.object({
  email: z.email("Invalid email address"),
});

export type ResendInvitationInput = z.infer<typeof resendInvitationSchema>;

// --- user schemas ---

export const setPasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type SetPasswordInput = z.infer<typeof setPasswordSchema>;

// --- admin schemas ---

export const updateUserSchema = z.object({
  userId: z.string(),
  name: z.string().min(1, "Name is required"),
  role: z.enum(["user", "admin"]),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const banUserSchema = z.object({
  userId: z.string(),
  banReason: z.string().optional(),
  banExpiresIn: z.number().optional(),
});

export type BanUserInput = z.infer<typeof banUserSchema>;
