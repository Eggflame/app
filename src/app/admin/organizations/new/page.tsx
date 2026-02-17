import { notFound, redirect } from "next/navigation";
import { Heading } from "@/components/admin/navigation/heading";
import { CreateOrganizationForm } from "@/components/admin/organizations/create-organization-form";
import { isAuthenticated } from "@/lib/auth/helpers";

export default async function CreateOrganizationPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Create Organization"
        description="Onboard a new Brand or Creator organization."
      />
      <CreateOrganizationForm />
    </div>
  );
}
