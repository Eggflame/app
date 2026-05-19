import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth-helpers";

async function Homepage() {
  const result = await requireAuth();
  if (result.user.role !== "admin") redirect("/login");
  redirect("/admin");
}

export default Homepage;
