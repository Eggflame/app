import { requireAdmin } from "@/lib/auth-helpers";

export default async function AdminInvoicesPage() {
  await requireAdmin();

  return <div className="container mx-auto space-y-4">Payout Page</div>;
}
