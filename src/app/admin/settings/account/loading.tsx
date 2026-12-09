// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Heading } from "@/components/shared/navigation/heading";
import {
  ControlSkeleton,
  FieldSkeleton,
  LoadingPage,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading
        title="Account"
        description="Your name, password and appearance."
      />
      <div className="space-y-10">
        <SectionShell title="Profile" description="Your name and password.">
          <FieldGroup className="max-w-sm">
            <div className="space-y-4">
              <FieldSkeleton label="Your name" />
              <ControlSkeleton className="w-24" />
            </div>
            <FieldSkeleton label="Current password" />
            <FieldSkeleton
              label="New password"
              description="At least 8 characters, with an uppercase letter, a number and a special character."
            />
            <div className="space-y-4">
              <FieldSkeleton label="Confirm new password" />
              <ControlSkeleton className="w-36" />
            </div>
          </FieldGroup>
        </SectionShell>
        <SectionShell
          title="Appearance"
          description="Choose how Eggflame looks on this device."
        >
          <div className="max-w-sm">
            <FieldSkeleton label="Theme" />
          </div>
        </SectionShell>
      </div>
    </LoadingPage>
  );
}
