"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  type Control,
  Controller,
  type FieldArray,
  type FieldArrayPath,
  type FieldPath,
  type FieldValues,
  useFieldArray,
} from "react-hook-form";
import {
  PLATFORM_LABELS,
  PLATFORM_OPTIONS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { canDeleteChannel } from "@/features/creators/channel-rules";
import { cn } from "@/lib/utils";

/**
 * Inline editor for a creator's `channels` field array, shared by the create
 * page and the overview form. The array element must match `channelEntrySchema`
 * (platform/handle, optional followerCount). Genericity over the parent form
 * type keeps the binding type-checked with no cast at the call site; the only
 * casts are the localized field-path construction below, which RHF requires for
 * any reusable field-array component.
 */
interface ChannelRowsEditorProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldArrayPath<T>;
  /** Show the editable follower-count column (overview only). */
  showFollowers?: boolean;
}

export function ChannelRowsEditor<T extends FieldValues>({
  control,
  name,
  showFollowers = false,
}: ChannelRowsEditorProps<T>) {
  const { fields, append, remove } = useFieldArray({ control, name });
  const gridCols = showFollowers
    ? "grid-cols-[200px_1fr_140px_40px]"
    : "grid-cols-[200px_1fr_40px]";
  const rowPath = (index: number, key: string) =>
    `${name}.${index}.${key}` as FieldPath<T>;

  return (
    <div className="rounded-md border">
      <div
        className={cn(
          "grid gap-3 border-b px-3 py-2 font-[family-name:var(--font-sans)] text-[11px] font-semibold tracking-[0.18em] text-muted-foreground",
          gridCols,
        )}
      >
        <span>PLATFORM</span>
        <Label
          required
          className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground"
        >
          HANDLE
        </Label>
        {showFollowers ? <span className="text-right">FOLLOWERS</span> : null}
        <span />
      </div>

      {fields.map((row, index) => {
        const gate = canDeleteChannel(fields.length);
        const trashButton = (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => remove(index)}
            disabled={!gate.allowed}
            aria-label="Remove channel"
          >
            <Trash2 className="size-3.5" />
          </Button>
        );
        return (
          <div
            key={row.id}
            className={cn(
              "grid items-center gap-3 border-b px-3 py-2 last:border-b-0",
              gridCols,
            )}
          >
            <Controller
              control={control}
              name={rowPath(index, "platform")}
              render={({ field }) => (
                <Select
                  value={String(field.value)}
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
              control={control}
              name={rowPath(index, "handle")}
              render={({ field, fieldState }) => (
                <Input
                  name={field.name}
                  ref={field.ref}
                  value={String(field.value ?? "")}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="@handle"
                  aria-invalid={fieldState.invalid || undefined}
                  className="h-9 text-sm"
                />
              )}
            />
            {showFollowers ? (
              <Controller
                control={control}
                name={rowPath(index, "followerCount")}
                render={({ field }) => (
                  <Input
                    type="number"
                    value={(field.value as number | undefined) ?? ""}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                      )
                    }
                    onBlur={field.onBlur}
                    name={field.name}
                    ref={field.ref}
                    placeholder="0"
                    className="h-9 text-right text-sm"
                  />
                )}
              />
            ) : null}
            {gate.allowed ? (
              trashButton
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>{trashButton}</span>
                </TooltipTrigger>
                <TooltipContent>{gate.reason}</TooltipContent>
              </Tooltip>
            )}
          </div>
        );
      })}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full justify-center rounded-none rounded-b-md text-xs text-muted-foreground hover:bg-muted/50"
        onClick={() =>
          append({ platform: "youtube", handle: "" } as FieldArray<
            T,
            FieldArrayPath<T>
          >)
        }
      >
        <Plus className="size-3.5" />
        Add channel
      </Button>
    </div>
  );
}
