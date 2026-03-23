"use client";

import { UserX2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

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
    <div className="fixed top-14 left-0 right-0 z-50 bg-primary/10 border-b border-primary/20 text-primary py-2 backdrop-blur-sm">
      <div className="flex justify-between container mx-auto items-center">
        <p className="font-medium">
          You are impersonating {session?.user.name} ({session?.user.email})
        </p>
        <Button variant="outline" size="sm" onClick={handleStopImpersonating}>
          <UserX2 className="size-4 mr-1" />
          Stop Impersonating
        </Button>
      </div>
    </div>
  );
}
