import { Settings } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { Heading } from "@/components/shared/navigation/heading";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth-helpers";

async function SettingsPage() {
  await requireAdmin();

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Settings" description="Platform settings" />
      <Card>
        <CardContent className="py-8">
          <EmptyState
            icon={Settings}
            message="Settings will be available here soon."
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default SettingsPage;
