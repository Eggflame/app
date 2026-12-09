// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
"use client";

import { PageTitle } from "@/components/shared/page-title";
import { TextLink } from "@/components/shared/text-link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4">
      <PageTitle>Something went wrong</PageTitle>
      <p className="text-muted-foreground">
        An unexpected error occurred. Please try again.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => reset()}
          className="text-sm text-link"
        >
          Try again
        </button>
        <TextLink href="/" className="text-sm">
          Go back home
        </TextLink>
      </div>
    </div>
  );
}
