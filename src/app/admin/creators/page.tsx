import { Heading } from "@/components/shared/navigation/heading";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { OrganizationsDataTable as DataTable } from "@/features/organizations/components/admin/data-table";
import { ExportCreatorsCsvButton } from "@/features/organizations/components/admin/export-creators-csv-button";
import { getOrganizationsWithMembers } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";

export default async function OrganizationsPage() {
  await requireAdmin();

  const organizations = await getOrganizationsWithMembers("creator");

  const stripeStatuses = new Map<
    string,
    { isDetailsSubmitted: boolean; canReceivePayouts: boolean }
  >();

  await Promise.allSettled(
    organizations.map(async (org) => {
      if (!org.stripeAccountId) return;
      try {
        const status = await getStripeAccountStatus(org.stripeAccountId);
        stripeStatuses.set(org.id, status);
      } catch (e) {
        logger.error(
          { err: e, orgId: org.id },
          "Failed to fetch Stripe status for creator",
        );
      }
    }),
  );

  const data = organizations.map((org) => ({
    ...org,
    stripeStatus: stripeStatuses.get(org.id) ?? null,
  }));

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Creators"
        description="Manage your creators and users."
        action={<ExportCreatorsCsvButton />}
      />
      <DataTable
        data={data}
        basePath="/admin/creators"
        organizationType="creator"
      />
    </div>
  );
}
