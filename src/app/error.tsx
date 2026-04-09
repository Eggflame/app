"use client";

import Link from "next/link";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4">
      <h1 className="text-4xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground">
        An unexpected error occurred. Please try again.
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => reset()}
          className="text-sm underline underline-offset-4"
        >
          Try again
        </button>
        <Link href="/" className="text-sm underline underline-offset-4">
          Go back home
        </Link>
      </div>
    </div>
  );
}
