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
  notes,
}: {
  deliverableCount: number;
  payoutCount: number;
  deliverables: ReactNode;
  payouts: ReactNode;
  notes: ReactNode;
}) {
  return (
    <AnimatedTabs
      defaultValue="deliverables"
      urlParam="tab"
      tabs={["deliverables", "payouts", "notes"]}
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
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>
      </div>

      <AnimatedTabsContent value="deliverables">
        {deliverables}
      </AnimatedTabsContent>
      <AnimatedTabsContent value="payouts">{payouts}</AnimatedTabsContent>
      <AnimatedTabsContent value="notes">{notes}</AnimatedTabsContent>
    </AnimatedTabs>
  );
}
