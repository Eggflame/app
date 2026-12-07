import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth-helpers";
import { isObjectId } from "@/lib/object-id";

export async function requireRecord(
  ids: string[],
  find: () => Promise<unknown>,
) {
  const record = ids.every(isObjectId) ? find() : Promise.resolve(null);
  record.catch(() => {});
  await requireAdmin();
  if (!(await record)) notFound();
}
