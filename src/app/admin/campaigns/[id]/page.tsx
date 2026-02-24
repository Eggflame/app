import { notFound, redirect } from "next/navigation";
import { EditCampaignForm } from "@/components/admin/campaigns/edit-campaign-form";
import { BreadcrumbOverride } from "@/components/admin/navigation/breadcrumb-context";
import { Heading } from "@/components/admin/navigation/heading";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  const { id } = await params;

  // Fetch campaign to get data and brandId
  const campaign = await db.campaign.findUnique({
    where: { id },
  });

  if (!campaign) {
    notFound();
  }

  // Fetch Brands
  const brands = await db.organization.findMany({
    where: { type: "brand" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  // Fetch Creators
  const creators = await db.organization.findMany({
    where: { type: "creator" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <div className="container mx-auto space-y-4">
      <BreadcrumbOverride segment={id} label={campaign.name} />
      <Heading title={campaign.name} description={`Campaign details`} />
      <EditCampaignForm
        initialData={campaign}
        brands={brands}
        creators={creators}
      />
    </div>
  );
}
