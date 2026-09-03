import type { ReactNode } from "react";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export function CampaignDetailTabs({
  deliverableCount,
  payoutCount,
  deliverables,
  payouts,
  settings,
}: {
  deliverableCount: number;
  payoutCount: number;
  deliverables: ReactNode;
  payouts: ReactNode;
  settings: ReactNode;
}) {
  return (
    <AnimatedTabs
      defaultValue="deliverables"
      urlParam="tab"
      tabs={["deliverables", "payouts", "settings"]}
      className="w-full space-y-6"
    >
      <div className="border-b border-border/60">
        <TabsList className="justify-start -mb-px" variant="line">
          <TabsTrigger value="deliverables">
            Deliverables
            <TabCount>{deliverableCount}</TabCount>
          </TabsTrigger>
          <TabsTrigger value="payouts">
            Payouts
            <TabCount>{payoutCount}</TabCount>
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </div>

      <AnimatedTabsContent value="deliverables">
        {deliverables}
      </AnimatedTabsContent>
      <AnimatedTabsContent value="payouts">{payouts}</AnimatedTabsContent>
      <AnimatedTabsContent value="settings">{settings}</AnimatedTabsContent>
    </AnimatedTabs>
  );
}
