import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadingPage({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div aria-busy="true" className={className}>
      <span role="status" className="sr-only">
        Loading
      </span>
      {children}
    </div>
  );
}

export function TabsSkeleton({
  tabs,
}: {
  tabs: Record<string, React.ReactNode>;
}) {
  return (
    <div className="border-b border-border">
      <div className="-mb-px inline-flex h-9 w-fit items-center gap-1 p-[3px]">
        {Object.entries(tabs).map(([name, tab], index) => (
          <span
            key={name}
            className={cn(
              "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-1 text-sm font-medium",
              index === 0
                ? "text-foreground after:absolute after:inset-x-0 after:bottom-[-5px] after:h-0.5 after:bg-foreground"
                : "text-foreground/60 dark:text-muted-foreground",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TextSkeleton({
  className = "text-sm",
  width,
}: {
  className?: string;
  width: string;
}) {
  return (
    <div className={cn("flex h-lh min-w-0 items-center", className)}>
      <Skeleton className={cn("h-[0.8em]", width)} />
    </div>
  );
}

export function ControlSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-(--control-height) w-full", className)} />;
}

export function FieldSkeleton({
  label,
  description,
  hint,
  control,
}: {
  label: string;
  description?: string;
  hint?: string;
  control?: string;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <ControlSkeleton className={control} />
      {description && <FieldDescription>{description}</FieldDescription>}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </Field>
  );
}

export function AddressSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {[
        "Address line 1",
        "Address line 2",
        "City",
        "State or province",
        "Postal code",
        "Country",
      ].map((label) => (
        <FieldSkeleton key={label} label={label} />
      ))}
    </div>
  );
}

export function NotesSkeleton() {
  return (
    <SectionShell title="Internal notes">
      <Skeleton className="h-28.5 w-full" />
    </SectionShell>
  );
}

export function EntityHeaderSkeleton({
  status = false,
  action,
  phoneLines = 0,
}: {
  status?: boolean;
  action?: string;
  phoneLines?: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="min-w-56 flex-1">
        <div className="flex items-center gap-2">
          <TextSkeleton
            className="page-title min-w-0"
            width="w-56 max-w-full"
          />
          {status && <Skeleton className="h-5 w-16 shrink-0 rounded-full" />}
        </div>
        <TextSkeleton className="mt-1 text-small" width="w-56" />
        {[...Array(phoneLines).keys()].map((line) => (
          <TextSkeleton
            key={line}
            className="text-small sm:hidden"
            width="w-24"
          />
        ))}
      </div>
      {action && <ControlSkeleton className={cn("shrink-0", action)} />}
    </div>
  );
}

export function ActivitySkeleton({ rows }: { rows: number }) {
  return (
    <section>
      <h2 className="caps text-muted-foreground">Activity</h2>
      <ol className="mt-2">
        {[...Array(rows).keys()].map((row) => (
          <li
            key={row}
            className="flex items-center justify-between gap-3 border-t py-2.5"
          >
            <TextSkeleton className="text-small" width="w-40" />
            <TextSkeleton className="text-xs" width="w-20" />
          </li>
        ))}
      </ol>
    </section>
  );
}

export function RailStagesSkeleton({ stages }: { stages: number }) {
  return (
    <div className="flex flex-col">
      {[...Array(stages).keys()].map((stage) => (
        <div key={stage} className="flex gap-3">
          <Skeleton className="size-[17px] shrink-0 rounded-full" />
          <div className={stage < stages - 1 ? "pb-4" : undefined}>
            <TextSkeleton width="w-24" />
            <TextSkeleton className="text-small" width="w-36" />
          </div>
        </div>
      ))}
    </div>
  );
}
