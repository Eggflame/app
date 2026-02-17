import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DataTable } from "@/components/admin/campaigns/data-table";
import { Heading } from "@/components/admin/navigation/heading";
import { Button } from "@/components/ui/button";
import { getCampaignsByOrganization } from "@/db/campaigns";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  const { organizationId, q } = await searchParams;

  // Fetch only necessary fields for the selector
  const organizations = await db.organization.findMany({
    where: {
      type: {
        not: "admin",
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  let campaigns: any[] = [];

  if (typeof organizationId === "string") {
    campaigns = await getCampaignsByOrganization(organizationId, {
      q: typeof q === "string" ? q : undefined,
      expand: ["brand", "creator"],
    });
  }

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across organizations."
        action={
          <Button size="lg" asChild>
            <Link href="/admin/campaigns/new">
              <Plus className="mr-2 h-4 w-4" />
              Add Campaign
            </Link>
          </Button>
        }
      />
      <DataTable data={campaigns} organizations={organizations} />
    </div>
  );
}
