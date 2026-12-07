import { SettingsIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent } from "@/components/ui/card";

export function NoPlatformState() {
  return (
    <Card>
      <CardContent className="py-8">
        <EmptyState
          icon={SettingsIcon}
          message="No Platform row found. Run `pnpm script:migrate-admin-org-to-platform` to create one."
        />
      </CardContent>
    </Card>
  );
}
