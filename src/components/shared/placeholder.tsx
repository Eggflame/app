import { cn } from "@/lib/utils";

// En dash, not an em dash: em dashes are banned everywhere in this codebase.
export const PLACEHOLDER_GLYPH = "–";

type PlaceholderTone = "default" | "muted" | "faint";

const TONE_CLASSES: Record<PlaceholderTone, string> = {
  default: "",
  muted: "text-muted-foreground",
  faint: "text-muted-foreground/60",
};

interface PlaceholderProps {
  /** Visual weight. Callers that already color their wrapper should keep the "default" (bare) tone. */
  tone?: PlaceholderTone;
  className?: string;
}

/**
 * The one glyph for "this value is absent" across every cell and detail
 * field. Replaces hand-typed dashes so the codebase has a single, consistent
 * convention instead of three tones scattered per call site.
 */
export function Placeholder({ tone = "default", className }: PlaceholderProps) {
  return (
    <span className={cn(TONE_CLASSES[tone], className)}>
      {PLACEHOLDER_GLYPH}
    </span>
  );
}
