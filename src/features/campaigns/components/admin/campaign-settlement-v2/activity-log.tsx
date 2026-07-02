"use client";

import { ArrowUpRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { formatDateTime } from "@/lib/format";
import { SectionLabel } from "../campaign-settlement/section-label";
import type { V2Event } from "./state";

export function ActivityLog({ events }: { events: V2Event[] }) {
  const newestFirst = [...events]
    .reverse()
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <section>
      <SectionLabel>Activity</SectionLabel>
      <ol className="mt-2">
        <AnimatePresence initial={false}>
          {newestFirst.map((event) => (
            <motion.li
              key={event.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative flex items-baseline gap-3 border-l py-1.5 pl-4"
            >
              <span className="absolute -left-[3px] top-[13px] size-[5px] rounded-full bg-border" />
              <span className="w-44 shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                {formatDateTime(event.at)}
              </span>
              <span className="min-w-0 text-[13px]">{event.label}</span>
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
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}
