"use client";

import { Loader2 } from "lucide-react";
import {
  PanelDialog,
  PanelDialogBody,
  PanelDialogClose,
  PanelDialogFooter,
  PanelDialogHeader,
} from "@/components/shared/panel-dialog";
import { Button } from "@/components/ui/button";
import type { EntityCreationModalProps } from "./types";

export function EntityCreationModal({
  open,
  onOpenChange,
  breadcrumb,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: EntityCreationModalProps) {
  return (
    <PanelDialog open={open} onOpenChange={onOpenChange}>
      <PanelDialogHeader
        title={`${breadcrumb.parent} - ${breadcrumb.current}`}
        description={`${submitLabel} form`}
        breadcrumb={breadcrumb}
      />
      <PanelDialogBody>{children}</PanelDialogBody>
      <PanelDialogFooter>
        <PanelDialogClose disabled={isPending} />
        <Button
          size="sm"
          onClick={onSubmit}
          disabled={isPending}
          className="min-w-20"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </PanelDialogFooter>
    </PanelDialog>
  );
}
