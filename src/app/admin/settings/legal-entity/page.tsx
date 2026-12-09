// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { NoPlatformState } from "@/features/platform/components/no-platform-state";
import { PlatformSettingsForm } from "@/features/platform/components/platform-settings-form";
import { getPlatform } from "@/features/platform/db";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Legal entity · Settings" };

async function LegalEntityPage() {
  await requireAdmin();
  const platform = await getPlatform();

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Legal entity"
        description="The company name, address and tax ID Eggflame uses on invoices."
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
        <NoPlatformState />
      )}
    </div>
  );
}

export default LegalEntityPage;
