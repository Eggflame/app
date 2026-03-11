import { redirect } from "next/navigation";

async function Homepage() {
  redirect("/dashboard");
}

export default Homepage;
