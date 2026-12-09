// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
"use client";

import { useEffect } from "react";
import { PageTitle } from "@/components/shared/page-title";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin error boundary:", error);
  }, [error]);

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4">
      <PageTitle>Something went wrong</PageTitle>
      <p className="text-muted-foreground">
        An error occurred in the admin panel.
      </p>
      {error.digest && (
        <p className="font-mono text-xs text-muted-foreground">
          Error ID: {error.digest}
        </p>
      )}
      <button
        type="button"
        onClick={() => reset()}
        className="text-sm text-link"
      >
        Try again
      </button>
    </div>
  );
}
