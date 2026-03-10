import { z } from "zod";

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
