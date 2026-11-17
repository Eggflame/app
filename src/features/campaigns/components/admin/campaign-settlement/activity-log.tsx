"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/shared/copy-button";
import { formatShortDateTime } from "@/lib/format";
import { SectionLabel } from "./section-label";
import type { ActivityEvent } from "./types";

const VISIBLE_COUNT = 5;

export function ActivityLog({ events }: { events: ActivityEvent[] }) {
  const [showAll, setShowAll] = useState(false);
  const newestFirst = [...events].sort(
    (a, b) => b.at.getTime() - a.at.getTime(),
  );

  if (newestFirst.length === 0) return null;

  const collapsible = newestFirst.length - VISIBLE_COUNT >= 2;
  const visible =
    showAll || !collapsible ? newestFirst : newestFirst.slice(0, VISIBLE_COUNT);
  const hiddenCount = newestFirst.length - visible.length;

  return (
    <section>
      <SectionLabel>Activity</SectionLabel>
      <ol className="mt-2">
        {visible.map((event) => (
          <li
            key={event.id}
            className="flex items-baseline gap-3 border-t py-2.5"
          >
            <span className="min-w-0 flex-1 text-[13px]">{event.label}</span>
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
            <span className="ml-auto shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {formatShortDateTime(event.at)}
            </span>
          </li>
        ))}
      </ol>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-1 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          Show all {newestFirst.length}
        </button>
      )}
    </section>
  );
}
