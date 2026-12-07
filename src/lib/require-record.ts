import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth-helpers";
import { isObjectId } from "@/lib/object-id";

export async function requireRecord(
  ids: string[],
  find: () => Promise<unknown>,
) {
  await requireAdmin();
  if (!ids.every(isObjectId) || !(await find())) notFound();
}
