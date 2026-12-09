// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/components/ui/login-form";
import { isAuthenticated } from "@/lib/auth-helpers";

async function LoginPage() {
  const session = await isAuthenticated();

  if (session?.user && session.user.role === "admin") {
    redirect("/admin");
  }

  return (
    <div className="w-full max-w-md">
      <LoginForm />
    </div>
  );
}

export default LoginPage;
