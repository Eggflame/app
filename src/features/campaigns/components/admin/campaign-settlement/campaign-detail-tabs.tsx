import type { ReactNode } from "react";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export function CampaignDetailTabs({
  deliverableCount,
  releasableCount,
  overview,
  deliverables,
  payouts,
  settings,
}: {
  deliverableCount: number;
  /** Payouts that can be released right now, surfaced on the tab itself. */
  releasableCount: number;
  overview: ReactNode;
  deliverables: ReactNode;
  payouts: ReactNode;
  settings: ReactNode;
}) {
  return (
    <AnimatedTabs
      defaultValue="overview"
      urlParam="tab"
      tabs={["overview", "deliverables", "payouts", "settings"]}
      className="w-full space-y-6"
    >
      <div className="border-b border-border/60">
        <TabsList className="justify-start -mb-px" variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="deliverables">
            Deliverables
            <TabCount>{deliverableCount}</TabCount>
          </TabsTrigger>
          <TabsTrigger value="payouts">
            Payouts
            <TabCount>{releasableCount}</TabCount>
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </div>

      <AnimatedTabsContent value="overview">{overview}</AnimatedTabsContent>
      <AnimatedTabsContent value="deliverables">
        {deliverables}
      </AnimatedTabsContent>
      <AnimatedTabsContent value="payouts">{payouts}</AnimatedTabsContent>
      <AnimatedTabsContent value="settings">{settings}</AnimatedTabsContent>
    </AnimatedTabs>
  );
}
