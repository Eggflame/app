"use client";

import { Download } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminExportPayoutsCsvAction } from "@/features/payouts/actions";

export function ExportCsvButton() {
  const { execute, isPending } = useAction(adminExportPayoutsCsvAction, {
    onSuccess: ({ data }) => {
      if (!data?.csv) return;
      const blob = new Blob([data.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `payouts-${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("CSV exported successfully");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to export CSV");
    },
  });

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => execute()}
      disabled={isPending}
    >
      <Download data-icon="inline-start" />
      <span className="hidden sm:inline">Export CSV</span>
    </Button>
  );
}
