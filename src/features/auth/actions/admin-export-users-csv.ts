"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportUsersCsvAction = adminActionClient.action(async () => {
  const hdrs = await headers();
  const pageSize = 500;
  let offset = 0;
  const allUsers: Awaited<
    ReturnType<typeof auth.api.listUsers>
  >["users"] = [];

  // Paginate through all users
  // biome-ignore lint/correctness/noConstantCondition: pagination loop
  while (true) {
    const { users } = await auth.api.listUsers({
      query: { limit: pageSize, offset },
      headers: hdrs,
    });
    allUsers.push(...users);
    if (users.length < pageSize) break;
    offset += pageSize;
  }

  const csvHeaders = ["Name", "Email", "Role", "Email Verified", "Created At"];

  const rows = allUsers.map((u) => [
    u.name,
    u.email,
    u.role ?? "",
    u.emailVerified ? "Yes" : "No",
    u.createdAt.toISOString(),
  ]);

  return { csv: buildCsv(csvHeaders, rows) };
});
