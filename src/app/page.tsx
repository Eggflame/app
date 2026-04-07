import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth-helpers";

async function Homepage() {
  const session = await isAuthenticated();
  if (session?.user.role === "admin") {
    redirect("/admin");
  }
  redirect("/dashboard");
}

export default Homepage;
