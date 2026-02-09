import { isAuthenticated } from "@/lib/auth/helpers";
import { redirect } from "next/navigation";

async function AdminPage() {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  return <div>AdminPage</div>;
}

export default AdminPage;
