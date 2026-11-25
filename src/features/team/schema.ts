import { z } from "zod";

export const inviteTeammateSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address")),
});

export type InviteTeammateInput = z.infer<typeof inviteTeammateSchema>;

export const removeTeammateSchema = z.object({
  memberId: z.string().min(1),
});

export type RemoveTeammateInput = z.infer<typeof removeTeammateSchema>;
