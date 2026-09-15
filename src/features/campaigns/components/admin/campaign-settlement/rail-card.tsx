import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "action" | "error" | "waiting" | "success";

const toneDot: Record<Tone, string> = {
  action: "bg-primary",
  error: "bg-destructive",
  waiting: "bg-muted-foreground/40",
  success: "bg-success",
};

export function ToneEyebrow({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em]",
        tone === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <span className={cn("size-1.5 rounded-full", toneDot[tone])} />
      {children}
    </p>
  );
}

export type NextUp = {
  tone: Tone;
  eyebrow: string;
  title: string;
  description?: ReactNode;
  cta?: ReactNode;
};

export function RailCard({
  stages,
  next,
  facts,
  details,
  previousInvoices,
}: {
  stages: ReactNode;
  next: NextUp;
  facts: ReactNode;
  details?: ReactNode;
  previousInvoices?: ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card">
      <div className="p-5">{stages}</div>
      <div className="border-t p-5">
        <ToneEyebrow tone={next.tone}>{next.eyebrow}</ToneEyebrow>
        <p className="mt-2 text-sm font-medium">{next.title}</p>
        {next.description && (
          <p className="mt-1 text-[13px] text-muted-foreground">
            {next.description}
          </p>
        )}
        {next.cta && <div className="mt-3.5 *:w-full">{next.cta}</div>}
      </div>
      {details && <div className="border-t px-5 py-3">{details}</div>}
      {previousInvoices && (
        <div className="border-t px-5 py-3">{previousInvoices}</div>
      )}
      <div className="border-t px-5 py-3">{facts}</div>
    </section>
  );
}

export function RailFacts({ children }: { children: ReactNode }) {
  return <dl>{children}</dl>;
}

export function RailFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="text-sm tabular-nums">{children}</dd>
    </div>
  );
}
