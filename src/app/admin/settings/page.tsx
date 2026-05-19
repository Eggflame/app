import { Settings } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { Heading } from "@/components/shared/navigation/heading";
import { Card, CardContent } from "@/components/ui/card";
import { PlatformSettingsForm } from "@/features/platform/components/platform-settings-form";
import { getPlatform } from "@/features/platform/db";
import { requireAdmin } from "@/lib/auth-helpers";

async function SettingsPage() {
  await requireAdmin();
  const platform = await getPlatform();

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Platform settings"
        description="Eggflame's legal entity details — used on self-billed invoices."
      />
      {platform ? (
        <PlatformSettingsForm
          platform={{
            legalName: platform.legalName,
            contactEmail: platform.contactEmail,
            address: platform.address
              ? {
                  line1: platform.address.line1,
                  line2: platform.address.line2 ?? null,
                  city: platform.address.city,
                  state: platform.address.state ?? null,
                  postalCode: platform.address.postalCode,
                  country: platform.address.country,
                }
              : null,
            taxId: platform.taxId,
            taxIdType: platform.taxIdType,
          }}
        />
      ) : (
        <Card>
          <CardContent className="py-8">
            <EmptyState
              icon={Settings}
              message="No Platform row found. Run `pnpm script:migrate-admin-org-to-platform` to create one."
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default SettingsPage;
