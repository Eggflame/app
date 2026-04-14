"use server";

import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportBrandsCsvAction = adminActionClient.action(async () => {
  const organizations = await getOrganizationsWithMembers("brand");

  const headers = [
    "Name",
    "Slug",
    "Approval Status",
    "Created At",
  ];

  const rows = organizations.map((org) => [
    org.name,
    org.slug,
    org.approvalStatus ?? "",
    org.createdAt.toISOString(),
  ]);

  return { csv: buildCsv(headers, rows) };
});
