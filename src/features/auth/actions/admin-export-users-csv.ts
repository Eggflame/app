"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportUsersCsvAction = adminActionClient.action(async () => {
  const { users } = await auth.api.listUsers({
    query: { limit: 500 },
    headers: await headers(),
  });

  const csvHeaders = ["Name", "Email", "Role", "Email Verified", "Created At"];

  const rows = users.map((u) => [
    u.name,
    u.email,
    u.role ?? "",
    u.emailVerified ? "Yes" : "No",
    u.createdAt.toISOString(),
  ]);

  return { csv: buildCsv(csvHeaders, rows) };
});
