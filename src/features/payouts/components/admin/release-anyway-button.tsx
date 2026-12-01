"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ReleaseAnywayDialog } from "@/features/payouts/components/admin/release-anyway-dialog";

export function ReleaseAnywayButton({
  payoutId,
  creatorName,
  amountFormatted,
}: {
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Release anyway
      </Button>
      <ReleaseAnywayDialog
        payoutId={payoutId}
        creatorName={creatorName}
        amountFormatted={amountFormatted}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
