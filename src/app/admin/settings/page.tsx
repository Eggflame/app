import { Settings } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { Heading } from "@/components/shared/navigation/heading";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { Card, CardContent } from "@/components/ui/card";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MembersDataTable } from "@/features/platform/components/members-data-table";
import { PlatformSettingsForm } from "@/features/platform/components/platform-settings-form";
import { getPlatform, getPlatformMembers } from "@/features/platform/db";
import { requireAdmin } from "@/lib/auth-helpers";

async function SettingsPage() {
  await requireAdmin();
  const [platform, members] = await Promise.all([
    getPlatform(),
    getPlatformMembers(),
  ]);

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Platform settings"
        description="Eggflame's legal entity and team members."
      />
      {platform ? (
        <AnimatedTabs
          defaultValue="legal"
          urlParam="tab"
          tabs={["legal", "members"]}
          className="w-full space-y-6"
        >
          <div className="border-b border-border/60">
            <TabsList className="justify-start -mb-px" variant="line">
              <TabsTrigger value="legal">Legal entity</TabsTrigger>
              <TabsTrigger value="members">
                Members
                <TabCount>{members.length}</TabCount>
              </TabsTrigger>
            </TabsList>
          </div>

          <AnimatedTabsContent value="legal">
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
          </AnimatedTabsContent>

          <AnimatedTabsContent value="members">
            <MembersDataTable
              data={members}
              organizationId={platform.organizationId}
            />
          </AnimatedTabsContent>
        </AnimatedTabs>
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
