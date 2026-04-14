"use client";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4">
      <h1 className="text-4xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground">
        An error occurred loading the dashboard. Please try again.
      </p>
      <button
        onClick={() => reset()}
        className="text-sm underline underline-offset-4"
        type="button"
      >
        Try again
      </button>
    </div>
  );
}
