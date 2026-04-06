"use server";

import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportCreatorsCsvAction = adminActionClient.action(
  async () => {
    const organizations = await getOrganizationsWithMembers("creator");

    const headers = [
      "Name",
      "Slug",
      "Approval Status",
      "Onboarding Complete",
      "Created At",
    ];

    const rows = organizations.map((org) => [
      org.name,
      org.slug,
      org.approvalStatus ?? "",
      org.onboardingComplete ? "Yes" : "No",
      org.createdAt.toISOString(),
    ]);

    return { csv: buildCsv(headers, rows) };
  },
);
