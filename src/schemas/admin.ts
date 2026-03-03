import { z } from "zod";

export const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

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
