import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Separator } from "@/components/ui/separator";
import { AccountSettings } from "@/features/account/components/account-settings";
import { AppearanceSettings } from "@/features/account/components/appearance-settings";

export function AccountSettingsView({ userName }: { userName: string }) {
  return (
    <div className="space-y-8">
      <SectionShell title="Profile" description="Your name and password.">
        <AccountSettings userName={userName} />
      </SectionShell>
      <Separator />
      <SectionShell
        title="Appearance"
        description="Choose how Eggflame looks on this device."
      >
        <AppearanceSettings />
      </SectionShell>
    </div>
  );
}
