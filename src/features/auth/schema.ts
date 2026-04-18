import { z } from "zod";

// --- shared password schema ---

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Must include an uppercase letter")
  .regex(/[0-9]/, "Must include a number")
  .regex(/[!@#$%^&*(),.?":{}|<>-]/, "Must include a special character");

// --- auth schemas ---

export const loginSchema = z.object({
  email: z.email(),
  password: strongPasswordSchema,
  rememberMe: z.boolean().default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const resendInvitationSchema = z.object({
  email: z.email("Invalid email address"),
});

export type ResendInvitationInput = z.infer<typeof resendInvitationSchema>;

// --- user schemas ---

export const setPasswordSchema = z
  .object({
    password: strongPasswordSchema,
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

// --- account settings schemas ---

export const updateAccountSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.email("Invalid email address"),
});

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
