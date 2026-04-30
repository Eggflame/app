"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FloatingInput } from "@/components/ui/floating-input";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import {
  PLATFORM_LABELS,
  PLATFORM_OPTIONS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { adminCreateCreatorAction } from "@/features/creators/actions";
import {
  type CreateCreatorInput,
  createCreatorSchema,
} from "@/features/creators/schema";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { useLocalStorageDraft } from "@/hooks/use-localstorage-draft";

const DRAFT_KEY = "eggflame:draft:creator-new";

type FormValues = CreateCreatorInput;

function emptyDefaults(): FormValues {
  return {
    name: "",
    ownerName: "",
    ownerEmail: "",
    channels: [
      { platform: "youtube", handle: "", url: "", followerCount: undefined },
    ],
  };
}

function formatTimeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function formatReach(channels: FormValues["channels"]): string {
  const total = channels.reduce(
    (sum, c) => sum + (typeof c.followerCount === "number" ? c.followerCount : 0),
    0,
  );
  if (total === 0) return "— total reach";
  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(1)}M total reach`;
  if (total >= 1_000) return `${Math.round(total / 1_000)}K total reach`;
  return `${total} total reach`;
}

export function CreatorCreatePage() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(createCreatorSchema),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "channels",
  });

  const draft = useLocalStorageDraft<FormValues>({ key: DRAFT_KEY });
  const hasRestoredRef = React.useRef(false);
  const hasSubmittedRef = React.useRef(false);

  React.useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    const restored = draft.restore();
    if (restored) {
      form.reset(restored.value, { keepDirty: true });
      toast.success("Restored your unsaved creator", {
        description: `From ${formatTimeAgo(restored.savedAt)} — saved locally on this device.`,
        action: {
          label: "Discard",
          onClick: () => {
            draft.clear();
            form.reset(emptyDefaults());
          },
        },
      });
    }
  }, [draft, form]);

  const watched = useWatch({ control: form.control });
  React.useEffect(() => {
    if (!form.formState.isDirty) return;
    draft.save(form.getValues());
  }, [watched, draft, form]);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const { execute, status } = useAction(adminCreateCreatorAction, {
    onSuccess: ({ data }) => {
      hasSubmittedRef.current = true;
      draft.clear();
      toast.success("Creator created");
      if (data?.orgId) {
        router.push(`/admin/creators/${data.orgId}`);
      } else {
        router.push("/admin/creators");
      }
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to create creator");
    },
  });

  const isPending = status === "executing";
  const isValid = form.formState.isValid;
  const channelsValue = form.watch("channels");
  const requiredCount = countMissingRequired(form.getValues());
  const readinessMessage = isValid
    ? "Ready to create — saved as draft on this device"
    : `Fill in ${requiredCount} required field${requiredCount === 1 ? "" : "s"} to create`;

  function onSubmit(values: FormValues) {
    execute(values);
  }

  function handleDiscard() {
    draft.clear();
    setDiscardOpen(false);
    router.push("/admin/creators");
  }

  return (
    <div className="container mx-auto max-w-5xl pb-32">
      <Link
        href="/admin/creators"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Creators
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-8">
        {/* Header */}
        <div className="space-y-1">
          <Controller
            control={form.control}
            name="name"
            render={({ field }) => (
              <input
                {...field}
                placeholder="Untitled creator"
                aria-label="Creator name"
                className="w-full bg-transparent border-0 outline-none placeholder:text-muted-foreground/40 font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold tracking-[-0.03em] leading-[1.1]"
              />
            )}
          />
          <p className="text-xs text-muted-foreground">
            created{" "}
            {new Date().toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>

        {/* OWNER */}
        <section className="space-y-4 border-t pt-6">
          <div className="flex items-baseline gap-2">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
              OWNER
            </p>
            <p className="text-xs text-muted-foreground">
              Primary contact for this creator
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="ownerName"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  label="Owner name"
                  errorText={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="ownerEmail"
              render={({ field, fieldState }) => (
                <FloatingInput
                  {...field}
                  type="email"
                  label="Owner email"
                  errorText={fieldState.error?.message}
                />
              )}
            />
          </div>
        </section>

        {/* CHANNELS & REACH */}
        <section className="space-y-4 border-t pt-6">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
                CHANNELS &amp; REACH
              </p>
              <p className="text-xs text-muted-foreground">
                At least one channel is required
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {fields.length} channel{fields.length === 1 ? "" : "s"} ·{" "}
              {formatReach(channelsValue ?? [])}
            </p>
          </div>

          <div className="rounded-md border">
            {/* Column headers */}
            <div className="grid grid-cols-[200px_1fr_1fr_140px_40px] gap-3 border-b px-3 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground font-[family-name:var(--font-sans)]">
              <span>PLATFORM</span>
              <span>HANDLE</span>
              <span>URL</span>
              <span className="text-right">FOLLOWERS</span>
              <span />
            </div>

            {fields.map((row, index) => (
              <div
                key={row.id}
                className="grid grid-cols-[200px_1fr_1fr_140px_40px] items-center gap-3 px-3 py-2 border-b last:border-b-0"
              >
                <Controller
                  control={form.control}
                  name={`channels.${index}.platform`}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLATFORM_OPTIONS.map((p) => (
                          <SelectItem key={p} value={p}>
                            <span className="inline-flex items-center gap-2">
                              <PlatformIcon platform={p} size={14} />
                              {PLATFORM_LABELS[p]}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <Controller
                  control={form.control}
                  name={`channels.${index}.handle`}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      placeholder="@handle"
                      aria-invalid={fieldState.invalid || undefined}
                      className="h-9 text-sm"
                    />
                  )}
                />
                <Controller
                  control={form.control}
                  name={`channels.${index}.url`}
                  render={({ field }) => (
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder="youtube.com/@handle"
                      className="h-9 text-sm"
                    />
                  )}
                />
                <Controller
                  control={form.control}
                  name={`channels.${index}.followerCount`}
                  render={({ field }) => (
                    <Input
                      type="number"
                      value={field.value ?? ""}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === "" ? undefined : Number(e.target.value),
                        )
                      }
                      onBlur={field.onBlur}
                      name={field.name}
                      ref={field.ref}
                      placeholder="0"
                      className="h-9 text-sm text-right"
                    />
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => remove(index)}
                  disabled={fields.length === 1}
                  aria-label="Remove channel"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-center rounded-none rounded-b-md text-xs text-muted-foreground hover:bg-muted/50"
              onClick={() =>
                append({
                  platform: "youtube",
                  handle: "",
                  url: "",
                  followerCount: undefined,
                })
              }
            >
              <Plus className="size-3.5" />
              Add channel
            </Button>
          </div>
        </section>

        <StickyFooter>
          <StickyFooterStatus
            saved={form.formState.isDirty}
            message={readinessMessage}
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (form.formState.isDirty) {
                  setDiscardOpen(true);
                } else {
                  router.push("/admin/creators");
                }
              }}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Create creator
            </Button>
          </div>
        </StickyFooter>
      </form>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this creator?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function countMissingRequired(values: FormValues): number {
  let n = 0;
  if (!values.name || values.name.length < 2) n += 1;
  if (!values.ownerName || values.ownerName.length < 2) n += 1;
  if (!values.ownerEmail) n += 1;
  for (const c of values.channels ?? []) {
    if (!c.handle) n += 1;
  }
  return n;
}
