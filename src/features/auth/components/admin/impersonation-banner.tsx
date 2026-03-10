"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";

export function ImpersonationBanner() {
  const router = useRouter();
  const { data: session } = authClient.useSession();

  if (!session?.session?.impersonatedBy) return null;

  const handleStopImpersonating = async () => {
    const res = await authClient.admin.stopImpersonating();
    if (res.error) {
      toast.error(res.error.message || "Failed to stop impersonating");
    } else {
      toast.success("Stopped impersonating");
      router.push("/admin/users");
      router.refresh();
    }
  };

  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-yellow-500 text-yellow-950 px-4 py-2 text-center text-sm font-medium">
      You are impersonating a user.{" "}
      <Button
        variant="outline"
        size="sm"
        className="ml-2 h-6 bg-yellow-600 border-yellow-700 text-yellow-50 hover:bg-yellow-700 hover:text-yellow-50"
        onClick={handleStopImpersonating}
      >
        Stop Impersonating
      </Button>
    </div>
  );
}
