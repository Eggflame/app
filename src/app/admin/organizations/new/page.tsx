import { CreateOrganizationForm } from "@/components/admin/organizations/create-organization-form";
import { isAuthenticated } from "@/lib/auth/helpers";
import { redirect } from "next/navigation";

export default async function CreateOrganizationPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          Create Organization
        </h1>
        <p className="text-muted-foreground">
          Onboard a new Brand or Creator organization.
        </p>
      </div>
      <CreateOrganizationForm />
    </div>
  );
}
