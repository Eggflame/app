import { XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";

export function RejectedView() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="max-w-md p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-destructive/10">
            <XCircle className="size-8 text-destructive" />
          </div>
          <h1 className="text-2xl font-bold">Application Not Approved</h1>
          <p className="text-muted-foreground">
            Unfortunately, your brand application was not approved at this time.
            If you believe this was a mistake or have questions, please contact
            our support team.
          </p>
        </div>
      </Card>
    </div>
  );
}
