import { Clock } from "lucide-react";
import { Card } from "@/components/ui/card";

export function PendingApprovalView() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="max-w-md p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="bg-primary/10 flex size-16 items-center justify-center rounded-full">
            <Clock className="text-primary size-8" />
          </div>
          <h1 className="text-2xl font-bold">Account Under Review</h1>
          <p className="text-muted-foreground">
            Your brand account is currently under review. We&apos;ll notify you
            once your account has been approved and you can start using the
            platform.
          </p>
        </div>
      </Card>
    </div>
  );
}
