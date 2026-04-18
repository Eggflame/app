import { Heading } from "@/components/shared/navigation/heading";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { OrganizationsDataTable as DataTable } from "@/features/organizations/components/admin/data-table";
import { ExportCreatorsCsvButton } from "@/features/organizations/components/admin/export-creators-csv-button";
import { requireAdmin } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

export default async function OrganizationsPage() {
  await requireAdmin();

  const creators = await db.creator.findMany({
    include: {
      organization: {
        include: {
          members: {
            where: { role: "owner" },
            include: { user: true },
          },
        },
      },
    },
  });

  const stripeStatuses = new Map<
    string,
    { isDetailsSubmitted: boolean; canReceivePayouts: boolean }
  >();

  await Promise.allSettled(
    creators.map(async (creator) => {
      if (!creator.stripeAccountId) return;
      try {
        const status = await getStripeAccountStatus(creator.stripeAccountId);
        stripeStatuses.set(creator.organization.id, status);
      } catch (e) {
        logger.error(
          { err: e, creatorId: creator.id },
          "Failed to fetch Stripe status for creator",
        );
      }
    }),
  );

  const rows = creators.map((creator) => ({
    id: creator.organization.id,
    name: creator.organization.name,
    slug: creator.organization.slug,
    type: "creator" as const,
    createdAt: creator.organization.createdAt,
    ownerEmail: creator.organization.members[0]?.user.email,
    stripeStatus: stripeStatuses.get(creator.organization.id) ?? null,
  }));

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Creators"
        description="Manage your creators and users."
        action={<ExportCreatorsCsvButton />}
      />
      <DataTable
        data={rows}
        basePath="/admin/creators"
        organizationType="creator"
      />
    </div>
  );
}
