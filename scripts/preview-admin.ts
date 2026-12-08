import { loginSchema } from "../src/features/auth/schema";

export const PREVIEW_ADMIN_EMAIL = "admin@preview.eggflame.test";

export function previewPasswordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password !== password.trim()) {
    problems.push("It has leading or trailing whitespace");
  }
  const result = loginSchema.shape.password.safeParse(password);
  if (!result.success) {
    problems.push(...result.error.issues.map((issue) => issue.message));
  }
  return problems;
}
