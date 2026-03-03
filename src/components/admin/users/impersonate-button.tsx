"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";

interface ImpersonateButtonProps {
  userId: string;
}

export function ImpersonateButton({ userId }: ImpersonateButtonProps) {
  const router = useRouter();

  const handleImpersonate = async () => {
    const res = await authClient.admin.impersonateUser({
      userId,
    });
    if (res.error) {
      toast.error(res.error.message || "Failed to impersonate");
    } else {
      toast.success("Impersonating user");
      router.push("/");
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleImpersonate}>
      Impersonate
    </Button>
  );
}
