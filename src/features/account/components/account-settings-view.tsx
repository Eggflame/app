import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { AccountSettings } from "@/features/account/components/account-settings";
import { AppearanceSettings } from "@/features/account/components/appearance-settings";

export function AccountSettingsView({ userName }: { userName: string }) {
  return (
    <div className="space-y-10">
      <SectionShell title="Profile" description="Your name and password.">
        <AccountSettings userName={userName} />
      </SectionShell>
      <SectionShell
        title="Appearance"
        description="Choose how Eggflame looks on this device."
      >
        <AppearanceSettings />
      </SectionShell>
    </div>
  );
}
