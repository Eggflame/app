"use client";

import { ExternalLink, Plus, Trash2 } from "lucide-react";
import {
  type Control,
  Controller,
  type FieldArray,
  type FieldArrayPath,
  type FieldPath,
  type FieldValues,
  useController,
  useFieldArray,
} from "react-hook-form";
import {
  PLATFORM_LABELS,
  PLATFORM_OPTIONS,
  PLATFORM_URL_PLACEHOLDERS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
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
import {
  buildChannelUrl,
  detectPlatformFromUrl,
  parseChannelHandleInput,
  resolveChannelUrl,
} from "@/features/creators/channel-url";
import type { ChannelPlatform } from "@/generated/prisma/enums";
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
    ? "grid-cols-[minmax(0,8rem)_minmax(0,1fr)_96px_36px] @max-[26rem]:grid-cols-[minmax(0,1fr)_96px_36px] @max-[26rem]:*:first:col-span-full @2xl:grid-cols-[200px_minmax(0,1fr)_140px_40px]"
    : "grid-cols-[minmax(0,8rem)_minmax(0,1fr)_36px] @2xl:grid-cols-[200px_minmax(0,1fr)_40px]";
  const rowPath = (index: number, key: string) =>
    `${name}.${index}.${key}` as FieldPath<T>;

  return (
    <div className="@container rounded-md border">
      <div
        className={cn(
          "grid gap-2 border-b px-2 py-2 font-[family-name:var(--font-sans)] text-[11px] font-semibold tracking-[0.18em] text-muted-foreground sm:gap-3 sm:px-3",
          gridCols,
        )}
      >
        <span>PLATFORM</span>
        <Label
          required
          className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground"
        >
          HANDLE OR URL
        </Label>
        {showFollowers ? <span className="text-right">FOLLOWERS</span> : null}
        <span />
      </div>

      {fields.map((row, index) => {
        const gate = canDeleteChannel(fields.length);
        return (
          <ChannelRow
            key={row.id}
            control={control}
            rowPath={rowPath}
            index={index}
            gridCols={gridCols}
            showFollowers={showFollowers}
            canRemove={gate.allowed}
            removeReason={gate.allowed ? undefined : gate.reason}
            onRemove={() => remove(index)}
          />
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

interface ChannelRowProps<T extends FieldValues> {
  control: Control<T>;
  rowPath: (index: number, key: string) => FieldPath<T>;
  index: number;
  gridCols: string;
  showFollowers: boolean;
  canRemove: boolean;
  removeReason?: string;
  onRemove: () => void;
}

function ChannelRow<T extends FieldValues>({
  control,
  rowPath,
  index,
  gridCols,
  showFollowers,
  canRemove,
  removeReason,
  onRemove,
}: ChannelRowProps<T>) {
  const trashButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="size-9 sm:size-8"
      onClick={onRemove}
      disabled={!canRemove}
      aria-label="Remove channel"
    >
      <Trash2 className="size-3.5" />
    </Button>
  );

  return (
    <div
      className={cn(
        "grid items-center gap-2 border-b px-2 py-2 last:border-b-0 sm:gap-3 sm:px-3",
        gridCols,
      )}
    >
      <ChannelInputs control={control} rowPath={rowPath} index={index} />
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
                  e.target.value === "" ? undefined : Number(e.target.value),
                )
              }
              onBlur={field.onBlur}
              name={field.name}
              ref={field.ref}
              placeholder="0"
              className="h-9 text-right text-base md:text-sm"
            />
          )}
        />
      ) : null}
      {canRemove ? (
        trashButton
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{trashButton}</span>
          </TooltipTrigger>
          <TooltipContent>{removeReason}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

export function ChannelInputs<T extends FieldValues>({
  control,
  rowPath,
  index,
}: {
  control: Control<T>;
  rowPath: (index: number, key: string) => FieldPath<T>;
  index: number;
}) {
  const { field: platformField } = useController({
    control,
    name: rowPath(index, "platform"),
  });
  const { field: handleField, fieldState: handleFieldState } = useController({
    control,
    name: rowPath(index, "handle"),
  });
  const { field: urlField } = useController({
    control,
    name: rowPath(index, "url"),
  });

  const platform = platformField.value as ChannelPlatform;
  const handleValue = String(handleField.value ?? "");
  const urlValue = urlField.value ? String(urlField.value) : "";
  const resolvedUrl = resolveChannelUrl(platform, handleValue, urlValue);

  return (
    <>
      <Select
        value={String(platformField.value)}
        onValueChange={platformField.onChange}
      >
        <SelectTrigger className="h-9 w-full text-sm" aria-label="Platform">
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
      <div className="min-w-0">
        <Input
          name={handleField.name}
          ref={handleField.ref}
          value={handleValue}
          onChange={handleField.onChange}
          onBlur={() => {
            const raw = handleField.value;
            const detected = detectPlatformFromUrl(raw);
            if (detected && detected.platform !== platform) {
              platformField.onChange(detected.platform);
              handleField.onChange(detected.handle);
              urlField.onChange(
                buildChannelUrl(detected.platform, detected.handle) ?? "",
              );
              handleField.onBlur();
              return;
            }

            const parsed = parseChannelHandleInput(platform, raw);
            handleField.onChange(parsed.handle);
            urlField.onChange(parsed.url ?? "");
            handleField.onBlur();
          }}
          placeholder={PLATFORM_URL_PLACEHOLDERS[platform]}
          aria-label="Handle or URL"
          aria-invalid={handleFieldState.invalid || undefined}
          className="h-9 text-base md:text-sm"
          endAdornment={
            resolvedUrl ? (
              <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open channel"
                className="-ml-1.5 -mr-2.5 flex size-9 items-center justify-center text-muted-foreground transition-colors hover:text-foreground md:ml-0 md:mr-0 md:size-auto"
              >
                <ExternalLink className="size-3.5" />
              </a>
            ) : (
              <ExternalLink
                aria-hidden
                className="size-3.5 text-muted-foreground/40"
              />
            )
          }
        />
        {handleFieldState.error?.message ? (
          <FieldError>{handleFieldState.error.message}</FieldError>
        ) : null}
      </div>
    </>
  );
}
