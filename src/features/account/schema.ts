import { z } from "zod";
import {
  type ChangePasswordInput,
  changePasswordSchema,
} from "@/features/auth/schema";

export const accountNameSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
});

export type AccountNameInput = z.infer<typeof accountNameSchema>;
export { type ChangePasswordInput, changePasswordSchema };
