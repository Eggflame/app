"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/shared/copy-button";
import { formatDateTime } from "@/lib/format";
import { SectionLabel } from "./section-label";
import type { ActivityEvent } from "./types";

const VISIBLE_COUNT = 5;

export function ActivityLog({ events }: { events: ActivityEvent[] }) {
  const [showAll, setShowAll] = useState(false);
  const newestFirst = [...events].sort(
    (a, b) => b.at.getTime() - a.at.getTime(),
  );

  if (newestFirst.length === 0) return null;

  const visible = showAll ? newestFirst : newestFirst.slice(0, VISIBLE_COUNT);
  const hiddenCount = newestFirst.length - visible.length;

  return (
    <section>
      <SectionLabel>Activity</SectionLabel>
      <ol className="mt-2">
        {visible.map((event) => (
          <li
            key={event.id}
            className="relative flex items-baseline gap-3 border-l py-1.5 pl-4"
          >
            <span className="absolute top-[11px] -left-[4.5px] size-2 rounded-full border border-border bg-background" />
            <span className="min-w-0 text-[13px]">{event.label}</span>
            {event.copy && (
              <CopyButton
                text={event.copy.text}
                label={event.copy.label}
                className="-my-1 self-center"
              />
            )}
            {event.action && (
              <a
                href={event.action.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                {event.action.label}
                <ArrowUpRight className="size-3" />
              </a>
            )}
            <span className="ml-auto shrink-0 whitespace-nowrap pl-3 text-xs tabular-nums text-muted-foreground">
              {formatDateTime(event.at)}
            </span>
          </li>
        ))}
      </ol>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-1 border-l pl-4 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          Show all {newestFirst.length}
        </button>
      )}
    </section>
  );
}
